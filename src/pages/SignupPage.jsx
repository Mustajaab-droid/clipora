import React from "react";
import { AuthForm } from "../components/AuthForm";

export function SignupPage({ next, onAuthenticated }) {
  return <AuthForm mode="signup" next={next} onAuthenticated={onAuthenticated} />;
}
