import { useQuery } from '@tanstack/react-query';
import { listTerritory, type TerritoryLevel } from './api';

export function useTerritoryOptions(level: TerritoryLevel, parentId = '', enabled = true) {
  return useQuery({
    queryKey: ['territory-catalog', level, parentId],
    queryFn: ({ signal }) => listTerritory(level, parentId, signal),
    enabled,
    staleTime: 5 * 60_000,
  });
}
