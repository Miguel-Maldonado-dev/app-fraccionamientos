import { LoginForm } from '@/features/auth/components/login-form'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>
}) {
  const { next, error } = await searchParams
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[radial-gradient(ellipse_at_top_left,#071F49_0%,#0A3B8C_40%,#087BE8_100%)] p-4 sm:p-8">
      <LoginForm next={next} error={error} />
    </main>
  )
}
