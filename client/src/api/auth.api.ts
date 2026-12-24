import type { AuthSession, LoginPayload, RegisterPayload } from '../types';
import { request } from './request';

export const registerRequest = (payload: RegisterPayload) =>
  request<AuthSession>({ method: 'post', url: '/auth/register', data: payload });

export const loginRequest = (payload: LoginPayload) =>
  request<AuthSession>({ method: 'post', url: '/auth/login', data: payload });
