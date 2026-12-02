import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { siteResourcesService } from '@/services/firebase/siteResources'
import type { SiteResourceInput } from '@/types/siteResource'

const KEY = ['siteResources'] as const

export function useSiteResources() {
  return useQuery({ queryKey: KEY, queryFn: () => siteResourcesService.list() })
}

function useInvalidating<TVars>(fn: (vars: TVars) => Promise<unknown>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  })
}

export const useCreateSiteResource = () => useInvalidating((input: SiteResourceInput) => siteResourcesService.create(input))
export const useUpdateSiteResource = () =>
  useInvalidating(({ id, updates }: { id: string; updates: Partial<SiteResourceInput> }) => siteResourcesService.update(id, updates))
export const useDeleteSiteResource = () => useInvalidating((id: string) => siteResourcesService.remove(id))
export const useReorderSiteResources = () => useInvalidating((ids: string[]) => siteResourcesService.reorder(ids))
export const useImportSiteResources = () => useInvalidating((items: SiteResourceInput[]) => siteResourcesService.importMany(items))
