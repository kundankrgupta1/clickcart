import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import PDFDocument from 'pdfkit';
import { Order, OrderItem, OrderStatus, User } from '../../database/entities';

export interface SalesReportFilter {
  startDate?: string;
  endDate?: string;
  category?: string;
}

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItemsRepo: Repository<OrderItem>,
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
  ) {}

  async getOverview() {
    const orders = await this.ordersRepo.find({
      relations: ['items'],
      order: { createdAt: 'ASC' },
    });

    // An unpaid checkout (PAYMENT_PENDING) is not a sale yet.
    const validOrders = orders.filter((o) => o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.PAYMENT_PENDING);
    const totalRevenueCents = validOrders.reduce((acc, o) => acc + o.totalCents, 0);
    const totalOrders = validOrders.length;
    const averageOrderValueCents = totalOrders > 0 ? Math.round(totalRevenueCents / totalOrders) : 0;
    const activeCustomers = await this.usersRepo.count({
      where: { isActive: true },
    });

    // Revenue by category
    const categoryTotals = new Map<string, { revenueCents: number; units: number }>();
    for (const order of validOrders) {
      for (const item of order.items ?? []) {
        const entry = categoryTotals.get(item.categoryName) ?? { revenueCents: 0, units: 0 };
        entry.revenueCents += item.lineTotalCents;
        entry.units += item.quantity;
        categoryTotals.set(item.categoryName, entry);
      }
    }

    const categoryPerformance = Array.from(categoryTotals.entries())
      .map(([category, stats]) => ({
        category,
        revenueCents: stats.revenueCents,
        units: stats.units,
      }))
      .sort((a, b) => b.revenueCents - a.revenueCents);

    // Daily revenue trend (last 14 days or all order days)
    const dailyMap = new Map<string, { revenueCents: number; orders: number }>();
    for (const order of validOrders) {
      const day = order.createdAt.toISOString().slice(0, 10);
      const curr = dailyMap.get(day) ?? { revenueCents: 0, orders: 0 };
      curr.revenueCents += order.totalCents;
      curr.orders += 1;
      dailyMap.set(day, curr);
    }

    const revenueSeries = Array.from(dailyMap.entries()).map(([date, v]) => ({
      date,
      revenueCents: v.revenueCents,
      orders: v.orders,
    }));

    return {
      kpis: {
        totalRevenueCents,
        totalOrders,
        averageOrderValueCents,
        activeCustomers,
      },
      categoryPerformance,
      revenueSeries,
    };
  }

  async getSalesReportRows(filter: SalesReportFilter) {
    const qb = this.orderItemsRepo
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.order', 'order')
      .where('order.status NOT IN (:...excluded)', { excluded: [OrderStatus.CANCELLED, OrderStatus.PAYMENT_PENDING] });

    if (filter.startDate) {
      qb.andWhere('order.createdAt >= :startDate', {
        startDate: new Date(filter.startDate),
      });
    }
    if (filter.endDate) {
      const end = new Date(filter.endDate);
      end.setHours(23, 59, 59, 999);
      qb.andWhere('order.createdAt <= :endDate', { endDate: end });
    }
    if (filter.category && filter.category !== 'ALL') {
      qb.andWhere('LOWER(item.categoryName) = :cat', {
        cat: filter.category.toLowerCase(),
      });
    }

    qb.orderBy('order.createdAt', 'DESC');
    const items = await qb.getMany();

    return items.map((item) => ({
      orderNumber: item.order.orderNumber,
      date: item.order.createdAt.toISOString().slice(0, 10),
      customerName: item.order.customerName,
      category: item.categoryName,
      productTitle: item.productTitle,
      sku: item.sku,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      lineTotalCents: item.lineTotalCents,
      status: item.order.status,
      currency: item.order.currency,
    }));
  }

  async exportCsv(filter: SalesReportFilter): Promise<string> {
    const rows = await this.getSalesReportRows(filter);
    const header = [
      'Order Number',
      'Date',
      'Customer',
      'Category',
      'Product',
      'SKU',
      'Qty',
      'Unit Price (INR)',
      'Line Total (INR)',
      'Status',
    ];
    const escape = (val: string | number) => {
      const s = String(val);
      return s.includes(',') || s.includes('"') || s.includes('\n')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.orderNumber,
          r.date,
          r.customerName,
          r.category,
          r.productTitle,
          r.sku,
          r.quantity,
          (r.unitPriceCents / 100).toFixed(2),
          (r.lineTotalCents / 100).toFixed(2),
          r.status,
        ]
          .map(escape)
          .join(','),
      ),
    ];
    return lines.join('\r\n');
  }

  async exportPdfBuffer(filter: SalesReportFilter): Promise<Buffer> {
    const rows = await this.getSalesReportRows(filter);
    const totalCents = rows.reduce((sum, r) => sum + r.lineTotalCents, 0);

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(18).fillColor('#0F172A').text('Sales & Revenue Report', { align: 'left' });
      doc
        .fontSize(10)
        .fillColor('#475569')
        .text(
          `Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC  |  Category: ${filter.category || 'ALL'}  |  Range: ${filter.startDate || 'Start'} to ${filter.endDate || 'Present'}`,
        );
      doc.moveDown(0.5);
      doc
        .fontSize(12)
        .fillColor('#1D4ED8')
        .text(`Line Items: ${rows.length}   |   Gross Revenue: INR ${(totalCents / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
      doc.moveDown(1);

      // Table Header
      const startY = doc.y;
      doc.fontSize(9).fillColor('#0F172A');
      doc.text('Order #', 40, startY, { width: 95 });
      doc.text('Date', 135, startY, { width: 65 });
      doc.text('Category', 200, startY, { width: 85 });
      doc.text('Product / SKU', 285, startY, { width: 155 });
      doc.text('Qty', 445, startY, { width: 30, align: 'right' });
      doc.text('Total', 485, startY, { width: 65, align: 'right' });
      doc.moveTo(40, startY + 14).lineTo(550, startY + 14).stroke('#CBD5E1');
      doc.y = startY + 20;

      for (const row of rows.slice(0, 150)) {
        if (doc.y > 760) {
          doc.addPage();
        }
        const y = doc.y;
        doc.fontSize(8.5).fillColor('#334155');
        doc.text(row.orderNumber, 40, y, { width: 95 });
        doc.text(row.date, 135, y, { width: 65 });
        doc.text(row.category, 200, y, { width: 85 });
        doc.text(`${row.productTitle.slice(0, 26)} (${row.sku})`, 285, y, { width: 155 });
        doc.text(String(row.quantity), 445, y, { width: 30, align: 'right' });
        doc.text(`INR ${(row.lineTotalCents / 100).toFixed(2)}`, 485, y, {
          width: 65,
          align: 'right',
        });
        doc.moveDown(0.6);
      }

      doc.end();
    });
  }
}
