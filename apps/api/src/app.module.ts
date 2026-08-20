import { Module } from '@nestjs/common';
import { DbService } from './db/db.service.js';
import { CacheService } from './cache/cache.service.js';
import { GeosearchService } from './geosearch/geosearch.service.js';
import { GeosearchController } from './geosearch/geosearch.controller.js';
import { ReportService } from './report/report.service.js';
import { ReportController } from './report/report.controller.js';
import { RateLimitGuard } from './common/rate-limit.guard.js';

@Module({
  controllers: [GeosearchController, ReportController],
  providers: [DbService, CacheService, GeosearchService, ReportService, RateLimitGuard],
})
export class AppModule {}
