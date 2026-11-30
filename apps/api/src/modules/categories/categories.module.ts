import { Module } from '@nestjs/common';

import { CategoriesController } from './categories.controller';
import { CategoriesRepository } from './categories.repository';
import { CategoriesService } from './categories.service';
import { CopyDefaultsListener } from './listeners/copy-defaults.listener';

@Module({
  controllers: [CategoriesController],
  providers: [CategoriesRepository, CategoriesService, CopyDefaultsListener],
  exports: [CategoriesService],
})
export class CategoriesModule {}
