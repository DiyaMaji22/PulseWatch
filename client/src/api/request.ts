import type { AxiosRequestConfig } from 'axios';
import type { ApiEnvelope } from '../types';
import api from './axios';

/** Sends a request and unwraps the `{ data }` envelope. */
export async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const response = await api.request<ApiEnvelope<T>>(config);
  return response.data.data;
}
