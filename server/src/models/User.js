import mongoose from "mongoose";

const UserSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true },
    emailVerified: Boolean,
    googleId: String,
    // Google profile picture address (googleusercontent.com), saved at Google sign-in for the avatar.
    avatarUrl: String,
    verificationHash: String,
    verificationExpiresAt: Number,
    resetHash: String,
    resetExpiresAt: Number,
    // Raised when the password is reset or changed; login tokens carrying an older number stop working.
    tokenVersion: Number,
    // true when the user chose a password (signup, reset, change); false for Google-only accounts
    // whose password is random and unknown. Missing on older accounts: see hasPassword().
    passwordLogin: Boolean,
  },
  { timestamps: true }
);

export const UserModel = mongoose.model("User", UserSchema);
