import {
  type AnswerResponse,
  type AttemptItem,
  normalizeAnswer,
} from '@english-bot/api-contract/client';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AudioButton, cx } from '../../components/ui';
import { MainAction } from '../../telegram/buttons';
import { hapticSelect } from '../../telegram/webapp';
import { sentenceFromTokens } from './state';

export interface ExerciseProps {
  item: AttemptItem;
  /** Результат проверки, когда ответ уже отправлен. */
  result: AnswerResponse | null;
  /** Ответ, отправленный пользователем (для подсветки). */
  given: string | null;
  sending: boolean;
  onSubmit: (answer: string) => void;
}

const CHOICE_TYPES = new Set([
  'choice_en_ru',
  'choice_ru_en',
  'listening',
  'choose_form',
  'translate_choice',
]);

/** Заголовок задания по типу. */
function useTitle(item: AttemptItem): string {
  const { t } = useTranslation();
  switch (item.type) {
    case 'choice_en_ru':
    case 'choice_ru_en':
      return t('player.choose_translation');
    case 'listening':
      return t('player.listen_choose');
    case 'spell_letters':
      return t('player.assemble');
    case 'fill_gap':
      return t('player.fill_gap');
    case 'choose_form':
      return t('player.choose_form');
    case 'word_order':
      return t('player.word_order');
    case 'find_error':
      return t('player.find_error');
    case 'translate_choice':
      return t('player.translate_choice');
  }
}

export function Exercise(props: ExerciseProps) {
  const title = useTitle(props.item);
  const { item } = props;
  return (
    <section data-testid={`exercise-${item.type}`} className="space-y-4">
      <p className="text-sm text-hint">{title}</p>
      {item.type === 'listening' && (
        <div className="flex justify-center">
          <AudioButton url={item.payload.audio_url} autoPlay />
        </div>
      )}
      {item.payload.prompt && item.type !== 'find_error' && (
        <p
          className="text-title font-semibold"
          lang={item.type === 'choice_en_ru' ? 'en' : undefined}
        >
          {item.payload.prompt}
        </p>
      )}
      {item.payload.hint && <p className="text-hint">{item.payload.hint}</p>}
      {CHOICE_TYPES.has(item.type) && <Choice {...props} />}
      {item.type === 'spell_letters' && (
        <Assemble {...props} pieces={item.payload.letters ?? []} joiner="" />
      )}
      {item.type === 'word_order' && (
        <Assemble {...props} pieces={item.payload.tokens ?? []} joiner=" " />
      )}
      {item.type === 'fill_gap' && <FillGap {...props} />}
      {item.type === 'find_error' && <FindError {...props} />}
    </section>
  );
}

const same = (a: string, b: string) => normalizeAnswer(a) === normalizeAnswer(b);

function optionClass(option: string, props: ExerciseProps): string {
  const { result, given } = props;
  if (!result) return 'bg-bg-secondary';
  if (same(option, result.correct_answer)) return 'bg-success text-white';
  if (given !== null && same(option, given)) return 'bg-error text-white';
  return 'bg-bg-secondary opacity-60';
}

/** Выбор варианта: проверка по тапу (FE-08). */
function Choice(props: ExerciseProps) {
  const options = props.item.payload.options ?? [];
  return (
    <div className="grid gap-2">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          data-testid="option"
          disabled={props.result !== null || props.sending}
          onClick={() => props.onSubmit(option)}
          className={cx(
            'min-h-tap rounded-btn px-4 py-3 text-left text-base transition-colors duration-fast',
            optionClass(option, props),
          )}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

/**
 * Сборка из плиток: буквы слова (spell_letters) или слова предложения (word_order).
 * Тап по плитке добавляет её, «Стереть» убирает последнюю; проверка — главной кнопкой.
 */
function Assemble({
  pieces,
  joiner,
  ...props
}: ExerciseProps & { pieces: string[]; joiner: string }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<number[]>([]);
  const done = props.result !== null;
  const text =
    joiner === ' '
      ? sentenceFromTokens(picked.map((i) => pieces[i] as string))
      : picked.map((i) => pieces[i]).join('');
  return (
    <div className="space-y-4">
      <div
        data-testid="assembled"
        className={cx(
          'flex min-h-[56px] items-center rounded-btn px-4 text-title',
          done ? (props.result?.is_correct ? 'bg-success/15' : 'bg-error/15') : 'bg-bg-secondary',
        )}
        lang="en"
      >
        {text}
      </div>
      <div className="flex flex-wrap gap-2">
        {pieces.map((piece, i) => (
          <button
            key={`${piece}-${i}`}
            type="button"
            data-testid="tile"
            disabled={done || picked.includes(i)}
            onClick={() => {
              hapticSelect();
              setPicked([...picked, i]);
            }}
            className="min-h-tap min-w-tap rounded-btn bg-bg-secondary px-3 text-title disabled:opacity-30"
          >
            {piece}
          </button>
        ))}
      </div>
      {!done && (
        <button
          type="button"
          disabled={picked.length === 0}
          onClick={() => setPicked(picked.slice(0, -1))}
          className="min-h-tap rounded-btn px-3 text-link disabled:opacity-40"
        >
          {t('player.erase')}
        </button>
      )}
      {!done && (
        <MainAction
          text={t('common.check')}
          disabled={picked.length !== pieces.length}
          loading={props.sending}
          onClick={() =>
            props.onSubmit(joiner === ' ' ? picked.map((i) => pieces[i]).join(' ') : text)
          }
        />
      )}
    </div>
  );
}

/** Ввод пропущенного слова: английская раскладка подсказывается атрибутом lang (FE-08). */
function FillGap(props: ExerciseProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const done = props.result !== null;
  const submit = () => {
    if (value.trim()) props.onSubmit(value);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input
        lang="en"
        inputMode="text"
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        maxLength={100}
        aria-label={t('player.type_here')}
        placeholder={t('player.type_here')}
        disabled={done}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className={cx(
          'min-h-tap w-full rounded-btn px-4 py-3 text-title outline-none',
          done ? (props.result?.is_correct ? 'bg-success/15' : 'bg-error/15') : 'bg-bg-secondary',
        )}
      />
      {!done && (
        <MainAction
          text={t('common.check')}
          disabled={!value.trim()}
          loading={props.sending}
          onClick={submit}
        />
      )}
    </form>
  );
}

/** Найти ошибку: тап по слову предложения. */
function FindError(props: ExerciseProps) {
  const { t } = useTranslation();
  const tokens = props.item.payload.tokens ?? [];
  return (
    <div className="space-y-3">
      <p className="text-sm text-hint">{t('player.tap_error')}</p>
      <div className="flex flex-wrap gap-2" lang="en">
        {tokens.map((token, i) => (
          <button
            key={`${token}-${i}`}
            type="button"
            data-testid="token"
            disabled={props.result !== null || props.sending}
            onClick={() => props.onSubmit(token)}
            className={cx('min-h-tap rounded-btn px-3 text-title', optionClass(token, props))}
          >
            {token}
          </button>
        ))}
      </div>
    </div>
  );
}
