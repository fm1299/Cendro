import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'auth:public';

/** Lets a route be called without an access token. Every other route needs one. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
