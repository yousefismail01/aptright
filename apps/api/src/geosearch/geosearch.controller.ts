import { Controller, Get, Query } from '@nestjs/common';
import type { AutocompleteResponse } from '@aptscore/contracts';
import { GeosearchService } from './geosearch.service.js';

@Controller('api/address')
export class GeosearchController {
  constructor(private readonly geosearch: GeosearchService) {}

  @Get('autocomplete')
  async autocomplete(@Query('q') q?: string): Promise<AutocompleteResponse> {
    return { suggestions: await this.geosearch.autocomplete(q ?? '') };
  }
}
