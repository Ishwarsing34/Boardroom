"use client";

import type React from "react";
import BrandMark from "~/components/brand/BrandMark";
import ThemeToggle from "~/components/theme/ThemeToggle";
import { Suspense, useState } from "react";
import { motion, AnimatePresence, useReducedMotion, type Variants } from "framer-motion";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Eye, EyeOff, Sparkles } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { api, ApiError } from "../../lib/api";

interface FormData {
  username: string;
  email: string;
  password: string;
}
type FieldErrors = Partial<Record<keyof FormData, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function safeNext(next: string | null): string {
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")) return next;
  return "/dashboard";
}

function validate(form: FormData, isSignup: boolean): FieldErrors {
  const errs: FieldErrors = {};
  if (isSignup) {
    const u = form.username.trim();
    if (u.length < 2 || u.length > 32) errs.username = "Username must be 2–32 characters";
  }
  if (!EMAIL_RE.test(form.email.trim())) errs.email = "Enter a valid email address";
  if (isSignup) {
    if (form.password.length < 8 || form.password.length > 128) errs.password = "Password must be 8–128 characters";
  } else if (form.password.length === 0) {
    errs.password = "Password is required";
  }
  return errs;
}

function AuthForm() {
  const searchParams = useSearchParams();
  const reduce = useReducedMotion();
  const [isSignup, setIsSignup] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("error");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [form, setForm] = useState<FormData>({ username: "", email: "", password: "" });

  const handleInputChange = (field: keyof FormData, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (message) setMessage("");
    if (fieldErrors[field]) setFieldErrors((p) => ({ ...p, [field]: undefined }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setMessage("");
    const errs = validate(form, isSignup);
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setIsLoading(true);
    try {
      if (isSignup) {
        await api.signup({ username: form.username.trim(), email: form.email.trim(), password: form.password });
      } else {
        await api.signin({ email: form.email.trim(), password: form.password });
      }
      setMessageType("success");
      setMessage("Authentication successful! Redirecting…");
      window.location.assign(safeNext(searchParams.get("next")));
      return;
    } catch (error) {
      setMessageType("error");
      if (error instanceof ApiError) {
        if (error.status === 429) {
          setMessage("Too many attempts, try again in a few minutes");
        } else {
          setMessage(error.message);
          if (error.fields) {
            const fe: FieldErrors = {};
            (["username", "email", "password"] as const).forEach((k) => {
              const first = error.fields?.[k]?.[0];
              if (first) fe[k] = first;
            });
            setFieldErrors(fe);
          }
        }
      } else {
        setMessage("Network error. Please check your connection.");
      }
    }
    setIsLoading(false);
  };

  const toggleMode = () => {
    setIsSignup((v) => !v);
    setMessage("");
    setFieldErrors({});
    setForm({ username: "", email: "", password: "" });
  };

  const containerVariants: Variants = {
    hidden: { opacity: 0, y: reduce ? 0 : 50 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: "easeOut", staggerChildren: 0.1 } },
  };
  const itemVariants: Variants = {
    hidden: { opacity: 0, x: reduce ? 0 : -20 },
    visible: { opacity: 1, x: 0, transition: { duration: 0.4, ease: "easeOut" } },
  };
  const buttonVariants: Variants = {
    hover: { scale: 1.02, boxShadow: "0 10px 30px rgba(255, 193, 7, 0.3)", transition: { duration: 0.2 } },
    tap: { scale: 0.98 },
  };

  const inputCls =
    "bg-white border-2 border-gray-300 text-gray-900 placeholder:text-gray-500 focus:border-yellow-400 focus:ring-4 focus:ring-yellow-400/20 transition-all duration-300 font-medium";

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-black to-gray-900 flex items-center justify-center p-4 relative overflow-hidden">
      {!reduce && (
        <>
          <motion.div
            className="absolute inset-0 opacity-10"
            animate={{
              background: [
                "radial-gradient(circle at 20% 50%, #fbbf24 0%, transparent 50%)",
                "radial-gradient(circle at 80% 20%, #fbbf24 0%, transparent 50%)",
                "radial-gradient(circle at 40% 80%, #fbbf24 0%, transparent 50%)",
                "radial-gradient(circle at 20% 50%, #fbbf24 0%, transparent 50%)",
              ],
            }}
            transition={{ duration: 8, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
          />
          {[...Array(6)].map((_, i) => (
            <motion.div
              key={i}
              className="absolute w-2 h-2 bg-yellow-400 rounded-full opacity-20"
              animate={{ y: [-20, -100, -20], x: [0, 30, 0], opacity: [0.2, 0.5, 0.2] }}
              transition={{ duration: 3 + i, repeat: Number.POSITIVE_INFINITY, delay: i * 0.5 }}
              style={{ left: `${10 + i * 15}%`, top: `${20 + i * 10}%` }}
            />
          ))}
        </>
      )}

      <ThemeToggle className="fixed right-4 top-4 z-20" />
      <motion.div variants={containerVariants} initial="hidden" animate="visible" className="w-full max-w-md relative z-10">
        <Card className="theme-original bg-white/95 backdrop-blur-xl border-2 border-yellow-400/30 shadow-2xl shadow-yellow-400/20 relative overflow-hidden">
          {!reduce && (
            <motion.div
              className="absolute inset-0 bg-gradient-to-r from-yellow-400/20 via-transparent to-yellow-400/20 pointer-events-none"
              animate={{ rotate: 360 }}
              transition={{ duration: 8, repeat: Number.POSITIVE_INFINITY, ease: "linear" }}
            />
          )}

          <CardHeader className="space-y-4 text-center relative z-10 bg-white/80 backdrop-blur-sm">
            <motion.div variants={itemVariants} className="flex items-center justify-center gap-2 text-sm font-semibold text-gray-900">
              <BrandMark className="h-9 w-9" title="Boardroom" />
            </motion.div>
            <motion.div variants={itemVariants} className="flex items-center justify-center gap-2">
              <Sparkles className="w-6 h-6 text-yellow-500" />
              <CardTitle className="text-3xl font-bold bg-gradient-to-r from-gray-900 via-yellow-600 to-gray-900 bg-clip-text text-transparent">
                {isSignup ? "Create Account" : "Welcome Back"}
              </CardTitle>
              <Sparkles className="w-6 h-6 text-yellow-500" />
            </motion.div>
          </CardHeader>

          <CardContent className="space-y-6 bg-white/90 backdrop-blur-sm relative z-10">
            <motion.form onSubmit={handleSubmit} noValidate className="space-y-5" variants={containerVariants}>
              <AnimatePresence mode="wait">
                {isSignup && (
                  <motion.div
                    key="username"
                    variants={itemVariants}
                    initial="hidden"
                    animate="visible"
                    exit={{ opacity: 0, height: 0 }}
                    className="space-y-2"
                  >
                    <Label htmlFor="username" className="text-gray-800 font-semibold">
                      Username
                    </Label>
                    <Input
                      id="username"
                      type="text"
                      autoComplete="username"
                      maxLength={32}
                      placeholder="Choose a username"
                      value={form.username}
                      onChange={(e) => handleInputChange("username", e.target.value)}
                      aria-invalid={!!fieldErrors.username}
                      className={inputCls}
                    />
                    {fieldErrors.username && <p className="text-sm text-red-600">{fieldErrors.username}</p>}
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.div variants={itemVariants} className="space-y-2">
                <Label htmlFor="email" className="text-gray-800 font-semibold">
                  Email Address
                </Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="Enter your email"
                  value={form.email}
                  onChange={(e) => handleInputChange("email", e.target.value)}
                  aria-invalid={!!fieldErrors.email}
                  className={inputCls}
                />
                {fieldErrors.email && <p className="text-sm text-red-600">{fieldErrors.email}</p>}
              </motion.div>

              <motion.div variants={itemVariants} className="space-y-2">
                <Label htmlFor="password" className="text-gray-800 font-semibold">
                  Password
                </Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={isSignup ? "new-password" : "current-password"}
                    maxLength={128}
                    placeholder={isSignup ? "At least 8 characters" : "Enter your password"}
                    value={form.password}
                    onChange={(e) => handleInputChange("password", e.target.value)}
                    aria-invalid={!!fieldErrors.password}
                    className={`${inputCls} pr-12`}
                  />
                  <motion.button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600 hover:text-yellow-600 transition-colors"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </motion.button>
                </div>
                {fieldErrors.password && <p className="text-sm text-red-600">{fieldErrors.password}</p>}
              </motion.div>

              <motion.div variants={itemVariants}>
                <motion.button
                  type="submit"
                  variants={buttonVariants}
                  whileHover="hover"
                  whileTap="tap"
                  disabled={isLoading}
                  className="w-full bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-400 hover:from-yellow-500 hover:via-yellow-600 hover:to-yellow-500 text-black font-bold py-4 px-6 rounded-lg transition-all duration-300 shadow-lg disabled:opacity-70 disabled:cursor-not-allowed relative overflow-hidden"
                >
                  <span className="relative z-10 flex items-center justify-center gap-2">
                    {isLoading ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        {isSignup ? "Creating Account..." : "Signing In..."}
                      </>
                    ) : isSignup ? (
                      "Create Account"
                    ) : (
                      "Sign In"
                    )}
                  </span>
                </motion.button>
              </motion.div>
            </motion.form>

            <AnimatePresence>
              {message && (
                <motion.div
                  initial={{ opacity: 0, y: -10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.95 }}
                  transition={{ duration: 0.3 }}
                >
                  <Alert
                    role="alert"
                    className={`border-2 ${
                      messageType === "success"
                        ? "bg-yellow-50 border-yellow-400 text-yellow-800"
                        : "bg-red-50 border-red-400 text-red-800"
                    } transition-all duration-200`}
                  >
                    <AlertDescription className="font-medium">{message}</AlertDescription>
                  </Alert>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.div variants={itemVariants} className="text-center pt-4 border-t border-gray-200">
              <motion.button
                type="button"
                onClick={toggleMode}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="text-gray-700 hover:text-yellow-600 font-medium transition-colors duration-200 hover:underline"
              >
                {isSignup ? "Already have an account? Sign in" : "Don't have an account? Create one"}
              </motion.button>
            </motion.div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-black" />}>
      <AuthForm />
    </Suspense>
  );
}
