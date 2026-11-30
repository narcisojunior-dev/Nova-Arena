'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { NewNickname, Password } from '@nova/schemas';
import { Button, Input } from '@nova/ui';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { errorMessage } from '@/shared/api/client';
import { useRegister } from '@/shared/api/hooks/users';
import { useFlags } from '@/shared/flags/useFlag';
import { useT } from '@/shared/i18n/react';
import { AuthHeader, FormAlert, textLink } from './AuthParts';
import { applyFieldErrors, hasFieldErrors } from './formErrors';
import { messages } from './messages';
import { safeNext, withNext } from './safeNext';

const LocalRegisterInput = z.object({ nickname: NewNickname, password: Password });
type LocalRegisterInput = z.infer<typeof LocalRegisterInput>;
const FIELDS = ['nickname', 'password'] as const;

/** `/cadastro`: cria uma conta local com nome de usuário e senha. */
export function RegisterScreen() {
  const t = useT(messages, 'RegisterScreen');
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const signUp = useRegister();
  const flags = useFlags();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<LocalRegisterInput>({
    resolver: zodResolver(LocalRegisterInput),
    mode: 'onTouched',
    defaultValues: { nickname: '', password: '' },
  });
  const nicknameField = register('nickname');
  const passwordField = register('password');

  // Erro que não pertence a nenhum campo (ex.: nome de usuário já usado).
  const generalError = signUp.isError && !hasFieldErrors(signUp.error, FIELDS) ? errorMessage(signUp.error) : null;

  function onSubmit(input: LocalRegisterInput) {
    signUp.mutate({ mode: 'USERNAME', ...input }, {
      onSuccess: () => router.replace(next),
      onError: (e) => {
        applyFieldErrors(e, setError, FIELDS);
      },
    });
  }

  // O cadastro público pode ser fechado nas configurações do site (flag `publicSignup`), por exemplo durante o beta.
  if (!flags.isLoading && !flags.flags.publicSignup) {
    return (
      <div className="flex flex-col gap-5">
        <AuthHeader title={t('fechadoTitulo')} description={t('fechadoDescricao')} />
        <Button asChild fullWidth>
          <Link href={withNext('/entrar', next)}>{t('entrar')}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <AuthHeader title={t('titulo')} description={t('descricao')} />

      <form noValidate className="flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)}>
        {generalError && <FormAlert>{generalError}</FormAlert>}
        <Input
          label="Nome de usuário"
          autoComplete="nickname"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
          hint="3 a 20 caracteres; sem palavrões ou termos ofensivos."
          error={errors.nickname?.message}
          {...nicknameField}
        />
        <Input label="Senha" type="password" autoComplete="new-password" error={errors.password?.message} {...passwordField} />
        <Button type="submit" size="lg" fullWidth loading={signUp.isPending}>
          {t('criarConta')}
        </Button>
      </form>

      <p className="text-center text-sm text-muted">
        Já tem conta?{' '}
        <Link href={withNext('/entrar', next)} className={textLink}>
          {t('entrar')}
        </Link>
      </p>
    </div>
  );
}
