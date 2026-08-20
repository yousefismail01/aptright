import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import type { AutocompleteResponse } from '@aptscore/contracts';
import { GeosearchService } from './geosearch.service.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';

@UseGuards(RateLimitGuard)
@Controller('api/address')
export class GeosearchController {
  constructor(private readonly geosearch: GeosearchService) {}

  @Get('autocomplete')
  async autocomplete(@Query('q') q?: string): Promise<AutocompleteResponse> {
    return { suggestions: await this.geosearch.autocomplete(q ?? '') };
  }
}
