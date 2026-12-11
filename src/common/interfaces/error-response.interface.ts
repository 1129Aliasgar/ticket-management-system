export interface ErrorResponse {
  success: false;
  statusCode: number;
  message: string | string[];
  error: string;
  requestId?: string;
  path: string;
  timestamp: string;
}
