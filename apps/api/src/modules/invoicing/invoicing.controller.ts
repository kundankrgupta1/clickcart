import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Put, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthAdminPayload, AuthUserPayload, CurrentAdmin, CurrentUser } from '../../common/decorators/current-user.decorator';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreditNoteService } from './credit-note.service';
import { InvoiceService } from './invoice.service';
import { InvoiceQueryDto, InvoiceSettingsDto, RecordIrnDto } from './invoicing.dto';

const safeName = (n: string) => n.replace(/[^A-Za-z0-9-]+/g, '_');

function sendPdf(res: Response, pdf: Buffer, invoiceNumber: string, download: boolean, kind = 'Invoice') {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${kind}_${safeName(invoiceNumber)}.pdf"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(pdf);
}

/** FR-INVC-001: invoices for the admin panel. */
@ApiTags('Invoices')
@Controller('api/v1/admin')
export class AdminInvoicesController {
  constructor(private readonly invoices: InvoiceService) {}

  @Get('invoices')
  @CentralAdminOnly()
  list(@Query() query: InvoiceQueryDto) {
    return this.invoices.list(query);
  }

  @Get('invoices/:id')
  @CentralAdminOnly()
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.findWithLines({ id });
  }

  @Get('orders/:orderId/invoices')
  @CentralAdminOnly()
  forOrder(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.invoices.listForOrder(orderId);
  }

  @Get('invoices/:id/pdf')
  @CentralAdminOnly()
  async pdf(@Param('id', ParseUUIDPipe) id: string, @Query('download') download: string | undefined, @Res() res: Response) {
    const inv = await this.invoices.findWithLines({ id });
    sendPdf(res, await this.invoices.pdf(inv), inv.invoiceNumber, download === '1');
  }

  @Get('invoices/:id/e-invoice')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'E-invoice JSON (INV-01 schema 1.1) for manual upload to the IRP, with any problems found' })
  eInvoice(@Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.eInvoice(id);
  }

  @Put('invoices/:id/irn')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Record the IRN, acknowledgement and signed QR returned by the IRP' })
  recordIrn(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RecordIrnDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.invoices.recordIrn(id, dto, admin.sub);
  }

  @Get('invoice-settings')
  @CentralAdminOnly()
  settings() {
    return this.invoices.settings();
  }

  @Put('invoice-settings')
  @CentralAdminOnly()
  updateSettings(@Body() dto: InvoiceSettingsDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.invoices.updateSettings(dto, admin.sub);
  }

  @Put('invoice-settings/signature')
  @CentralAdminOnly()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 300 * 1024 } }))
  @ApiOperation({ summary: 'Upload the authorised signature or stamp (PNG/JPEG, 300 KB max)' })
  setSignature(@UploadedFile() file: { buffer: Buffer; mimetype: string; size: number }, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.invoices.setSignature(file, admin.sub);
  }

  @Delete('invoice-settings/signature')
  @CentralAdminOnly()
  removeSignature(@CurrentAdmin() admin: AuthAdminPayload) {
    return this.invoices.removeSignature(admin.sub);
  }

  @Get('invoice-settings/signature')
  @CentralAdminOnly()
  async signature(@Res() res: Response) {
    const s = await this.invoices.signature();
    if (!s) {
      res.status(404).json({ success: false, statusCode: 404, message: 'No signature uploaded' });
      return;
    }
    res.setHeader('Content-Type', s.mime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.end(s.data);
  }
}

/** FR-INVC-001: a customer's own invoices. */
@ApiTags('Invoices')
@Controller('api/v1/orders/my')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CustomerInvoicesController {
  constructor(private readonly invoices: InvoiceService) {}

  @Get(':orderNumber/invoices')
  list(@Param('orderNumber') orderNumber: string, @CurrentUser() user: AuthUserPayload) {
    return this.invoices.listForCustomerOrder(user.sub, orderNumber);
  }

  @Get(':orderNumber/invoices/:id/pdf')
  async pdf(
    @Param('orderNumber') orderNumber: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUserPayload,
    @Res() res: Response,
  ) {
    const inv = await this.invoices.findForCustomer(user.sub, orderNumber, id);
    sendPdf(res, await this.invoices.pdf(inv), inv.invoiceNumber, true);
  }
}

/** FR-RET-001: credit notes for the admin panel. */
@ApiTags('Credit notes')
@Controller('api/v1/admin')
export class AdminCreditNotesController {
  constructor(private readonly notes: CreditNoteService) {}

  @Get('credit-notes')
  @CentralAdminOnly()
  list(@Query() query: InvoiceQueryDto) {
    return this.notes.list(query);
  }

  @Get('credit-notes/:id')
  @CentralAdminOnly()
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.notes.findWithLines(id);
  }

  @Get('orders/:orderId/credit-notes')
  @CentralAdminOnly()
  forOrder(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.notes.listForOrder(orderId);
  }

  @Get('credit-notes/:id/pdf')
  @CentralAdminOnly()
  async pdf(@Param('id', ParseUUIDPipe) id: string, @Query('download') download: string | undefined, @Res() res: Response) {
    const note = await this.notes.findWithLines(id);
    sendPdf(res, await this.notes.pdf(note), note.creditNoteNumber, download === '1', 'CreditNote');
  }

  @Get('credit-notes/:id/e-invoice')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'E-invoice JSON (document type CRN) for manual upload to the IRP' })
  eInvoice(@Param('id', ParseUUIDPipe) id: string) {
    return this.notes.eInvoice(id);
  }

  @Put('credit-notes/:id/irn')
  @CentralAdminOnly()
  recordIrn(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RecordIrnDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.notes.recordIrn(id, dto, admin.sub);
  }
}

/** FR-RET-001: a customer's own credit notes. */
@ApiTags('Credit notes')
@Controller('api/v1/orders/my')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CustomerCreditNotesController {
  constructor(private readonly notes: CreditNoteService) {}

  @Get(':orderNumber/credit-notes/:id/pdf')
  async pdf(
    @Param('orderNumber') orderNumber: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUserPayload,
    @Res() res: Response,
  ) {
    const note = await this.notes.findForCustomer(user.sub, orderNumber, id);
    sendPdf(res, await this.notes.pdf(note), note.creditNoteNumber, true, 'CreditNote');
  }
}
