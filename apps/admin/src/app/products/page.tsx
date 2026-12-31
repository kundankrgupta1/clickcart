'use client';

import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import {
    deleteAdminProduct,
    fetchAdminProducts,
    STOREFRONT_URL,
} from '@/lib/api-client';
import { formatMoney } from '@/lib/currency';
import { Product } from '@/lib/types';
import {
    AlertTriangle,
    CheckCircle2,
    ExternalLink,
    Pencil,
    Plus,
    Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

export default function AdminProductsPage() {
    const { token } = useAdminAuth();
    const [products, setProducts] = useState<Product[]>([]);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<Product | null>(null);
    const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    useEffect(() => {
        fetchAdminProducts(token)
            .then((list) => {
                setProducts(list);
                setStatusMsg(null);
            })
            .catch((err) => {
                setProducts([]);
                setStatusMsg({
                    type: 'err',
                    text: err instanceof Error ? err.message : 'Unable to load inventory',
                });
            });
    }, [token]);

    const handleConfirmDelete = async () => {
        if (!confirmDeleteProduct) return;
        const target = confirmDeleteProduct;
        setDeletingId(target.id);
        try {
            await deleteAdminProduct(target.id, token);
            setProducts((prev) => prev.filter((p) => p.id !== target.id));
            setStatusMsg({ type: 'ok', text: `Deleted "${target.title}".` });
            setConfirmDeleteProduct(null);
        } catch (err) {
            setStatusMsg({
                type: 'err',
                text: err instanceof Error ? err.message : 'Failed to delete product',
            });
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">
                        Smart Inventory &amp; SKUs
                    </h1>
                    <p className="mt-1 text-sm text-brand-muted">
                        Manage multi-variant stock counts, edit specifications, or remove discontinued products.
                    </p>
                </div>
                <div className="flex gap-2">
                    <Link href="/products/import">
                        <Button variant="outline">Bulk import</Button>
                    </Link>
                    <Link href="/products/new">
                        <Button>
                            <Plus className="h-4 w-4" />
                            Create Product
                        </Button>
                    </Link>
                </div>
            </div>

            {statusMsg && (
                <div
                    role="status"
                    className={`rounded-xl border px-4 py-3 text-xs font-medium ${statusMsg.type === 'ok'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-amber-200 bg-amber-50 text-amber-900'
                        }`}
                >
                    {statusMsg.text}
                </div>
            )}

            {confirmDeleteProduct && (
                <div
                    role="alertdialog"
                    aria-labelledby="del-title"
                    aria-describedby="del-desc"
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-5 py-4"
                >
                    <div>
                        <h2 id="del-title" className="text-sm font-bold text-red-900">
                            Delete &ldquo;{confirmDeleteProduct.title}&rdquo;?
                        </h2>
                        <p id="del-desc" className="text-xs text-red-800">
                            This permanently removes the product and all {confirmDeleteProduct.variants.length} SKU variant(s). Historical orders remain intact.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setConfirmDeleteProduct(null)}
                            disabled={deletingId === confirmDeleteProduct.id}
                        >
                            Cancel
                        </Button>
                        <Button
                            size="sm"
                            variant="danger"
                            onClick={handleConfirmDelete}
                            disabled={deletingId === confirmDeleteProduct.id}
                        >
                            {deletingId === confirmDeleteProduct.id ? 'Deleting...' : 'Confirm Delete'}
                        </Button>
                    </div>
                </div>
            )}

            <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <caption className="visually-hidden">Catalog inventory overview</caption>
                        <thead className="border-b border-brand-border bg-brand-subtle text-xs uppercase text-brand-muted">
                            <tr>
                                <th scope="col" className="px-5 py-3.5">Product</th>
                                <th scope="col" className="px-5 py-3.5">Category</th>
                                <th scope="col" className="px-5 py-3.5">Base Price</th>
                                <th scope="col" className="px-5 py-3.5">Variants</th>
                                <th scope="col" className="px-5 py-3.5">Stock Health</th>
                                <th scope="col" className="px-5 py-3.5 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {products.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-brand-muted">
                                        No products found. Click &ldquo;Create Product&rdquo; to publish your first SKU.
                                    </td>
                                </tr>
                            ) : (
                                products.map((p) => {
                                    const totalStock = p.variants.reduce((s, v) => s + v.stockQuantity, 0);
                                    const hasLowStock = p.variants.some(
                                        (v) => v.stockQuantity <= v.lowStockThreshold,
                                    );
                                    return (
                                        <tr key={p.id} className="hover:bg-slate-50/60">
                                            <td className="px-5 py-4">
                                                <p className="font-bold text-brand-ink">{p.title}</p>
                                                <p className="text-xs text-brand-muted">{p.brand}</p>
                                            </td>
                                            <td className="px-5 py-4 text-xs font-medium text-brand-ink">
                                                {p.category?.name || 'General'}
                                                {p.subcategory ? (
                                                    <span className="block text-[11px] text-brand-muted">
                                                        ↳ {p.subcategory.name}
                                                    </span>
                                                ) : null}
                                            </td>
                                            <td className="tabular-nums px-5 py-4 font-semibold text-brand-ink">
                                                {formatMoney(p.basePriceCents)}
                                            </td>
                                            <td className="tabular-nums px-5 py-4 text-xs text-brand-muted">
                                                {p.variants.length} SKUs ({totalStock} units)
                                            </td>
                                            <td className="px-5 py-4">
                                                {hasLowStock ? (
                                                    <Badge variant="warning">
                                                        <AlertTriangle className="h-3 w-3" /> Low Stock SKU
                                                    </Badge>
                                                ) : (
                                                    <Badge variant="trust">
                                                        <CheckCircle2 className="h-3 w-3" /> Healthy
                                                    </Badge>
                                                )}
                                            </td>
                                            <td className="px-5 py-4">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <a
                                                        href={`${STOREFRONT_URL}/products/${p.slug}`}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        aria-label={`View ${p.title} on Storefront`}
                                                        title="View on Storefront"
                                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-brand-border text-brand-muted hover:bg-brand-subtle hover:text-brand-primary"
                                                    >
                                                        <ExternalLink className="h-3.5 w-3.5" />
                                                    </a>
                                                    <Link
                                                        href={`/products/${p.id}/edit`}
                                                        aria-label={`Edit ${p.title}`}
                                                        title="Edit Product"
                                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-brand-border text-brand-ink hover:border-brand-primary hover:bg-blue-50 hover:text-brand-primary"
                                                    >
                                                        <Pencil className="h-3.5 w-3.5" />
                                                    </Link>
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmDeleteProduct(p)}
                                                        disabled={deletingId === p.id}
                                                        aria-label={`Delete ${p.title}`}
                                                        title="Delete Product"
                                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-brand-border text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </Card>
        </div>
    );
}
