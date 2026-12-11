export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface SectorFacet {
  name: string;
  count: number;
}

export interface ApiErrorPayload {
  error?: string;
  message?: string;
}
