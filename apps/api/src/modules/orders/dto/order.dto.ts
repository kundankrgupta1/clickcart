import {
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrderStatus, PaymentProvider } from '../../../database/entities/enums';

export class CheckoutItemDto {
  @ApiProperty()
  @IsUUID()
  variantId: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  quantity: number;
}

export class ShippingAddressDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  fullName: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  addressLine1: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  addressLine2?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  city: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  stateProvince: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  postalCode?: string;

  @ApiProperty({ default: 'IN' })
  @IsString()
  @IsNotEmpty()
  countryCode: string;
}

export class CreateOrderDto {
  @ApiProperty()
  @IsEmail()
  customerEmail: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  customerName: string;

  @ApiProperty({ type: ShippingAddressDto })
  @ValidateNested()
  @Type(() => ShippingAddressDto)
  shippingAddress: ShippingAddressDto;

  @ApiPropertyOptional({ enum: PaymentProvider, default: PaymentProvider.RAZORPAY })
  @IsOptional()
  @IsEnum(PaymentProvider)
  paymentProvider?: PaymentProvider;

  @ApiPropertyOptional({ default: 'INR' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  guestToken?: string;

  @ApiProperty({ type: [CheckoutItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CheckoutItemDto)
  items: CheckoutItemDto[];

  @ApiPropertyOptional({ example: '10AABCU9603R1ZX', description: 'FR-INVC-001: GSTIN for a business (B2B) invoice' })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9A-Za-z]{15}$/, { message: 'A GSTIN has 15 letters and digits' })
  buyerGstin?: string;

  @ApiPropertyOptional({ example: 'Sharma Traders', description: 'Business name on the B2B invoice (required with buyerGstin)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  buyerBusinessName?: string;

  @ApiPropertyOptional({ description: 'Coupon code; an invalid code fails the order with the reason' })
  @IsOptional()
  @IsString()
  couponCode?: string;

  @ApiPropertyOptional({ description: 'Total the customer reviewed, in paise. If the server total differs, the order is refused with 409.' })
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedTotalCents?: number;
}

export class QuoteDto {
  @ApiProperty({ type: [CheckoutItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CheckoutItemDto)
  items: CheckoutItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  couponCode?: string;

  @ApiPropertyOptional({ description: 'Delivery PIN code: adds shipping and the supplying warehouse' })
  @IsOptional()
  @IsString()
  postalCode?: string;

  @ApiPropertyOptional({ description: 'Delivery state: decides CGST and SGST or IGST' })
  @IsOptional()
  @IsString()
  stateProvince?: string;

  @ApiPropertyOptional({ description: 'For per-customer coupon limits when not signed in' })
  @IsOptional()
  @IsEmail()
  customerEmail?: string;
}

export class VerifyPaymentDto {
  @ApiProperty()
  @IsObject()
  payload: Record<string, string>;
}

/** FR-PAY-008: the courier paid over the cash it collected for a COD order. */
export class CodRemittanceDto {
  @ApiProperty({ description: 'Amount remitted by the courier for this order, in paise' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountCents!: number;

  @ApiProperty({ description: "The courier's remittance / bank reference" })
  @IsString()
  @Length(4, 80)
  reference!: string;
}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus })
  @IsEnum(OrderStatus)
  status: OrderStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  courierName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  trackingNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  location?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}
