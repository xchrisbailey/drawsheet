import { z } from "zod";

export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(120, "Name is too long."),
  email: z.email("Enter a valid email address.").transform((value) => value.trim().toLowerCase()),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password is too long."),
});

const adultConfirmationSchema = z
  .boolean({ error: "Confirm you are 18 or older." })
  .refine((value) => value, { message: "Confirm you are 18 or older." });

export const signUpPlayerSchema = signUpSchema.extend({
  adultConfirmed: adultConfirmationSchema,
});

export const playerActivationSchema = z.object({
  adultConfirmed: adultConfirmationSchema,
});

export const signInSchema = z.object({
  email: z.email("Enter a valid email address.").transform((value) => value.trim().toLowerCase()),
  password: z.string().min(1, "Enter your password."),
});

export const forgotPasswordSchema = z.object({
  email: z.email("Enter a valid email address.").transform((value) => value.trim().toLowerCase()),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Reset token is missing or invalid."),
  newPassword: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password is too long."),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignUpPlayerInput = z.infer<typeof signUpPlayerSchema>;
export type PlayerActivationInput = z.infer<typeof playerActivationSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
