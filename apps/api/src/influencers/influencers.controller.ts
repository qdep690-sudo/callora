import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { RoleName } from '@prisma/client';
import { AuthUser, CurrentUser, Public, Roles } from '../common/decorators';
import { StorageService } from '../common/storage.service';
import { InfluencersService } from './influencers.service';
import {
  AddMediaDto,
  CreateCategoryDto,
  UpdateAvailabilityDto,
  UpdateInfluencerProfileDto,
  UpdatePricingDto,
} from './influencers.dto';

@ApiTags('Influencers & Marketplace')
@Controller('influencers')
export class InfluencersController {
  constructor(
    private readonly service: InfluencersService,
    private readonly storage: StorageService,
  ) {}

  @Public()
  @Get()
  list(@Query() query: Record<string, string>) {
    return this.service.listMarketplace(query);
  }

  @Public()
  @Get('categories')
  categories() {
    return this.service.listCategories(false);
  }

  @ApiBearerAuth()
  @Roles(RoleName.ADMIN)
  @Post('categories')
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.service.createCategory(dto);
  }

  @ApiBearerAuth()
  @Roles(RoleName.INFLUENCER)
  @Get('me/dashboard')
  myDashboard(@CurrentUser() user: AuthUser) {
    return this.service.getMyDashboard(user.id);
  }

  @ApiBearerAuth()
  @Roles(RoleName.INFLUENCER)
  @Get('me/pricing-history')
  pricingHistory(@CurrentUser() user: AuthUser) {
    return this.service.getPricingHistory(user.id);
  }

  @ApiBearerAuth()
  @Roles(RoleName.INFLUENCER)
  @Put('profile')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateInfluencerProfileDto) {
    return this.service.updateProfile(user.id, dto);
  }

  @ApiBearerAuth()
  @Roles(RoleName.INFLUENCER)
  @Put('pricing')
  updatePricing(@CurrentUser() user: AuthUser, @Body() dto: UpdatePricingDto) {
    return this.service.updatePricing(user.id, dto);
  }

  @ApiBearerAuth()
  @Roles(RoleName.INFLUENCER)
  @Put('availability')
  updateAvailability(@CurrentUser() user: AuthUser, @Body() dto: UpdateAvailabilityDto) {
    return this.service.updateAvailability(user.id, dto);
  }

  @ApiBearerAuth()
  @Roles(RoleName.INFLUENCER)
  @Post('media')
  addMedia(@CurrentUser() user: AuthUser, @Body() dto: AddMediaDto) {
    return this.service.addMedia(user.id, dto);
  }

  @ApiBearerAuth()
  @Roles(RoleName.INFLUENCER)
  @Post('media/upload')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  async uploadMedia(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
    @Body('caption') caption?: string,
  ) {
    const uploaded = await this.storage.uploadFile(file, 'creator-media');
    const type = uploaded.mimeType.startsWith('video/') ? 'VIDEO' : 'IMAGE';
    return this.service.addMedia(user.id, { type, url: uploaded.url, caption });
  }

  @ApiBearerAuth()
  @Roles(RoleName.INFLUENCER)
  @Delete('media/:id')
  deleteMedia(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.deleteMedia(user.id, id);
  }

  @ApiBearerAuth()
  @Roles(RoleName.INFLUENCER)
  @Post('verification-docs')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file'))
  async uploadDoc(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
    @Body('docType') docType: string,
  ) {
    const uploaded = await this.storage.uploadFile(file, 'kyc-docs');
    return this.service.addVerificationDocument(user.id, docType || 'ID_PROOF', uploaded.url);
  }

  @Public()
  @Get(':idOrUsername')
  detail(@Param('idOrUsername') idOrUsername: string) {
    return this.service.getByIdOrUsername(idOrUsername);
  }
}
