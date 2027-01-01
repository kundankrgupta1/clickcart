import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { SellableStockInterceptor } from '../fulfillment/sellable-stock';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { WishlistService } from './wishlist.service';
import { MergeWishlistDto, ToggleWishlistDto } from './dto/wishlist.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUserPayload, CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Wishlist')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('api/v1/wishlist')
@UseInterceptors(SellableStockInterceptor)
export class WishlistController {
  constructor(private readonly wishlistService: WishlistService) {}

  @Get()
  @ApiOperation({ summary: 'List wishlisted products for authenticated user' })
  list(@CurrentUser() user: AuthUserPayload) {
    return this.wishlistService.list(user.sub);
  }

  @Post('toggle')
  @ApiOperation({ summary: 'Toggle a product in/out of wishlist for authenticated user' })
  toggle(
    @Body() dto: ToggleWishlistDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.wishlistService.toggle(dto.productId, user.sub);
  }

  @Delete(':productId')
  @ApiOperation({ summary: 'Remove a product from wishlist for authenticated user' })
  remove(
    @Param('productId') productId: string,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.wishlistService.remove(productId, user.sub);
  }

  @Post('merge')
  @ApiOperation({ summary: 'Merge guest wishlist items into authenticated user account' })
  merge(
    @Body() dto: MergeWishlistDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.wishlistService.mergeGuestToUser(user.sub, dto.guestToken);
  }
}
