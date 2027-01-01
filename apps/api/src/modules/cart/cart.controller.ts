import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { SellableStockInterceptor } from '../fulfillment/sellable-stock';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CartService } from './cart.service';
import { UpsertCartItemDto } from './dto/cart.dto';
import { OptionalJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUserPayload, CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Cart')
@Controller('api/v1/cart')
@UseGuards(OptionalJwtAuthGuard)
@UseInterceptors(SellableStockInterceptor)
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  @ApiOperation({ summary: 'Get persistent cart for user or guest token' })
  getCart(
    @CurrentUser() user?: AuthUserPayload,
    @Query('guestToken') guestToken?: string,
  ) {
    return this.cartService.getOrCreateCart(user?.sub, guestToken);
  }

  @Post('items')
  @ApiOperation({ summary: 'Add or update item quantity in persistent cart' })
  upsertItem(
    @Body() dto: UpsertCartItemDto,
    @CurrentUser() user?: AuthUserPayload,
  ) {
    return this.cartService.addOrUpdateItem(dto, user?.sub);
  }

  @Delete('items/:variantId')
  @ApiOperation({ summary: 'Remove an item from persistent cart' })
  removeItem(
    @Param('variantId') variantId: string,
    @CurrentUser() user?: AuthUserPayload,
    @Query('guestToken') guestToken?: string,
  ) {
    return this.cartService.removeItem(variantId, user?.sub, guestToken);
  }
}
