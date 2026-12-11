export interface SuccessResponse<T> {
  success: true;
  statusCode: number;
  data: T;
  requestId?: string;
  timestamp: string;
}