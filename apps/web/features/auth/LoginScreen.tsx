'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { usernameIdentityEmail } from '@nova/schemas';
import { Button, Input } from '@nova/ui';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLogin, useSession } from '@/shared/session/useSession';
import { AuthHeader, AuthSkeleton, FormAlert, textLink } from './AuthParts';
import { safeNext, withNext } from './safeNext';
import { TwoFactorStep } from './TwoFactorStep';
const LocalLoginInput = z.object({ username: z.string().min(1, 'Informe seu nome de usuário'), password: z.string().min(1, 'Informe sua senha') });
type LocalLoginInput = z.infer<typeof LocalLoginInput>;

/**
 * `/entrar`: nome de usuário + senha, com volta para a página de origem (`?next=`). Para quem tem a verificação em duas
 * etapas ativa, a senha leva ao passo do código (`?etapa=codigo` quando chega do login social).
 */
export function LoginScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const { user, isLoading } = useSession();
  const login = useLogin();
  const [step, setStep] = useState<'password' | 'code'>(params.get('etapa') === 'codigo' ? 'code' : 'password');
  const [expired, setExpired] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LocalLoginInput>({ resolver: zodResolver(LocalLoginInput), defaultValues: { username: '', password: '' } });
  const usernameField = register('username');
  const passwordField = register('password');

  // Quem já está logado (ou acabou de entrar) não fica nesta tela.
  useEffect(() => {
    if (user) router.replace(next);
  }, [user, router, next]);

  if (isLoading || user) return <AuthSkeleton />;

  if (step === 'code') {
    return (
      <TwoFactorStep
        onDone={() => router.replace(next)}
        onRestart={(message) => {
          setExpired(message);
          setStep('password');
        }}
      />
    );
  }

  function submit(input: LocalLoginInput) {
    setExpired(null);
    const username = input.username.trim();
    const normalizedUsername = username.toLowerCase();
    const email = normalizedUsername.includes('@') ? normalizedUsername : usernameIdentityEmail(normalizedUsername);
    login.mutate({ email, password: input.password }, {
      onSuccess: (result) => {
        if ('twoFactorRequired' in result) setStep('code');
        else router.replace(next);
      },
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <AuthHeader title="Entrar" description="Acesse suas inscrições e acompanhe seus campeonatos." />

      <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit(submit)}>
        {login.isError ? <FormAlert>Nome de usuário ou senha incorretos.</FormAlert> : expired ? <FormAlert>{expired}</FormAlert> : null}
        <Input label="Nome de usuário" autoComplete="username" autoCapitalize="none" spellCheck={false} error={errors.username?.message} {...usernameField} />
        <div className="flex flex-col gap-1.5">
          <Input label="Senha" type="password" autoComplete="current-password" error={errors.password?.message} {...passwordField} />
          <Link href="/recuperar-senha" className={`${textLink} self-end py-1 text-sm`}>
            Recuperar acesso por e-mail
          </Link>
        </div>
        <Button type="submit" size="lg" fullWidth loading={login.isPending}>
          Entrar
        </Button>
      </form>

      <p className="text-center text-sm text-muted">
        Ainda não tem conta?{' '}
        <Link href={withNext('/cadastro', next)} className={textLink}>
          Criar conta
        </Link>
      </p>
    </div>
  );
}
