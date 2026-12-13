import React from "react";
import { AuthForm } from "../components/AuthForm";

export function LoginPage({ next, onAuthenticated }) {
  return <AuthForm mode="login" next={next} onAuthenticated={onAuthenticated} />;
}
