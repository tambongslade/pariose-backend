import { SetMetadata } from '@nestjs/common';

/**
 * Marks a route as accessible without authentication.
 * If a valid Bearer token is sent anyway, `request.user` is still populated.
 */
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
