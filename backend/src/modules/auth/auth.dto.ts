import { IsEmail, IsOptional, IsString, Length, Matches } from 'class-validator';

export class RegisterDto {
  @IsEmail() email!: string;

  @IsString()
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,72}$/, {
    message: 'Password needs 8+ chars with upper, lower and digit',
  })
  password!: string;

  @IsString() @Length(2, 80) name!: string;

  @IsOptional() @IsString() @Length(2, 80) workspaceName?: string;

  @IsOptional() @Matches(/^\+?[0-9]{8,15}$/) phone?: string;
}

export class LoginDto {
  @IsEmail() email!: string;
  @IsString() password!: string;
}

export class RefreshDto {
  @IsString() refreshToken!: string;
}
