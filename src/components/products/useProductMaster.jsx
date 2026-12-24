import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { buildProductRoleOptions, PRODUCT_ROLES } from '@/components/products/productMaster';
import { buildProductPriceIndex } from '@/components/products/productPriceIndex';

export const PRODUCT_MASTER_QUERY_KEY = ['productMaster'];
const EMPTY_PRODUCTS = Object.freeze([]);

/** `projectId` is honoured by the server for administrators only: it selects that project's account prices. */
export function useProductMaster(enabled = true, projectId = null) {
  const query = useQuery({
    queryKey: projectId ? [...PRODUCT_MASTER_QUERY_KEY, projectId] : PRODUCT_MASTER_QUERY_KEY,
    queryFn: async () => {
      const response = await base44.functions.invoke('getAuthorizedProductMaster', projectId ? { project_id: projectId } : {});
      return response?.data || { products: [] };
    },
    staleTime: 5 * 60 * 1000,
    // A replaced international list reaches an open design within five minutes.
    refetchInterval: (current) => (current.state.data?.price_list?.list_id ? 5 * 60 * 1000 : false),
    enabled,
  });

  const products = Array.isArray(query.data?.products) ? query.data.products : EMPTY_PRODUCTS;

  const derived = useMemo(() => {
    const roleOptions = {};

    for (const role of Object.values(PRODUCT_ROLES)) {
      roleOptions[role] = buildProductRoleOptions(products, role);
    }

    return { ...buildProductPriceIndex(products), roleOptions };
  }, [products]);

  return {
    products,
    ...derived,
    canEdit: query.data?.can_edit === true,
    canViewPrices: query.data?.can_view_prices === true,
    priceList: query.data?.price_list || null,
    territory: query.data?.territory || 'UK',
    loading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useProductRoleOptions(role, enabled = true) {
  const master = useProductMaster(enabled);
  return {
    options: master.roleOptions?.[role] || [],
    loading: master.loading,
    error: master.error,
    refetch: master.refetch,
  };
}