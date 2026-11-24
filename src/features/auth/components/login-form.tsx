'use client'

import { AlertCircle, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import { useActionState, useState } from 'react'
import { BrandLogo } from '@/components/brand-logo'
import { Button } from '@/components/ui/button'
import { login } from '@/features/auth/actions'
import { MSG_INACTIVO } from '../messages'

const CAMPO =
  'h-12 w-full rounded-lg border border-[#D5E2F3] bg-[#EEF4FD] px-4 text-base text-[#071F49] sm:text-sm outline-none transition-colors placeholder:text-[#7A8CA5] focus:border-[#087BE8] focus:bg-white focus-visible:ring-2 focus-visible:ring-[#087BE8]/25 motion-reduce:transition-none ' +
  // Autocompletado del navegador: misma letra y fondo que el campo (Chrome la muestra más chica hasta el clic).
  '[&:-webkit-autofill::first-line]:font-[inherit] [&:-webkit-autofill::first-line]:text-base sm:[&:-webkit-autofill::first-line]:text-sm [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_#EEF4FD] [&:-webkit-autofill]:[-webkit-text-fill-color:#071F49]'

const ETIQUETA = 'flex items-center gap-2 text-sm font-medium text-[#071F49]'
const ICONO = 'size-5 shrink-0 text-[#087BE8]'

export function LoginForm({ next, error }: { next?: string; error?: string }) {
  const [state, formAction, pending] = useActionState(login, null)
  const [showPassword, setShowPassword] = useState(false)

  const message = state && !state.ok ? state.error : error === 'inactive' ? MSG_INACTIVO : null

  return (
    <section className="w-full max-w-[460px] rounded-3xl bg-white px-6 py-9 shadow-[0_24px_60px_-28px_rgba(7,31,73,0.55)] sm:px-12 sm:py-11">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="mt-2 mb-4 w-[220px] sm:mt-3 sm:mb-6 sm:w-[260px] [&_img]:h-auto [&_img]:w-full">
          <BrandLogo width={260} preload />
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[26px] font-semibold leading-tight text-[#071F49]">
            Bienvenido
          </h1>
          <p className="text-sm text-[#3A5378]">Inicia sesión en el panel de administración</p>
        </div>
      </div>
      {/* Chrome en iPhone agrega `__gcruniqueid` al formulario y sus campos (autocompletado) antes de hidratar. */}
      <form action={formAction} className="mt-8 flex flex-col gap-5" suppressHydrationWarning>
        <input type="hidden" name="next" value={next ?? ''} />
        <div className="flex flex-col gap-2">
          <label htmlFor="email" className={ETIQUETA}>
            <Mail className={ICONO} strokeWidth={2} aria-hidden="true" />
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className={CAMPO}
            suppressHydrationWarning
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="password" className={ETIQUETA}>
            <LockKeyhole className={ICONO} strokeWidth={2} aria-hidden="true" />
            Contraseña
          </label>
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              className={`${CAMPO} pr-12`}
              suppressHydrationWarning
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-[#3A5378] outline-none hover:text-[#071F49] focus-visible:ring-2 focus-visible:ring-[#087BE8]/40"
            >
              {showPassword ? <EyeOff className="size-5" strokeWidth={1.75} /> : <Eye className="size-5" strokeWidth={1.75} />}
            </button>
          </div>
        </div>
        {message && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg bg-danger-light p-3 text-sm text-danger-foreground"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}
        <Button
          type="submit"
          loading={pending}
          className="mt-1 h-13 w-full rounded-lg border-0 bg-gradient-to-r from-[#0757DC] via-[#087BE8] to-[#00C7D9] font-semibold text-white hover:opacity-95 focus-visible:ring-[#087BE8]"
        >
          Iniciar sesión
        </Button>
        <p className="text-center text-sm text-[#3A5378]">¿No tienes una cuenta? Contacta a tu administración</p>
      </form>
    </section>
  )
}
