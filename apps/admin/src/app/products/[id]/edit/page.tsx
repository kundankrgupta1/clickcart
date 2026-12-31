'use client';

import { ProductEditorForm } from '@/components/ProductEditorForm';
import { Button } from '@/components/ui/button';
import { Card, Skeleton } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import { fetchAdminProductById } from '@/lib/api-client';
import { Product } from '@/lib/types';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

export default function EditProductPage() {
    const params = useParams<{ id: string }>();
    const { token } = useAdminAuth();
    const [product, setProduct] = useState<Product | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!params?.id || !token) return;
        setLoading(true);
        fetchAdminProductById(params.id, token)
            .then((data) => {
                setProduct(data);
                setError(null);
            })
            .catch((err) => {
                setError(err instanceof Error ? err.message : 'Unable to load product');
            })
            .finally(() => setLoading(false));
    }, [params?.id, token]);

    if (loading) {
        return (
            <div className="space-y-4">
                <Skeleton className="h-12 w-72" />
                <Skeleton className="h-96 w-full rounded-2xl" />
            </div>
        );
    }

    if (error || !product) {
        return (
            <Card className="p-8 text-center">
                <h1 className="text-lg font-bold text-brand-ink">Unable to Load Product</h1>
                <p className="mt-1 text-sm text-brand-muted">{error || 'Product not found'}</p>
                <Link href="/products" className="mt-4 inline-block">
                    <Button variant="outline">Back to Inventory</Button>
                </Link>
            </Card>
        );
    }

    return <ProductEditorForm initialProduct={product} />;
}
