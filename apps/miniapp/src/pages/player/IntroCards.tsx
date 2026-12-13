import type { IntroCard } from '@english-bot/api-contract/client';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AudioButton, Card, preloadAudio } from '../../components/ui';
import { MainAction } from '../../telegram/buttons';

/** Карточки знакомства блока: показываются один раз перед заданиями блока (FE-08). */
export function IntroCards({ cards, onDone }: { cards: IntroCard[]; onDone: () => void }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const card = cards[index] as IntroCard;

  useEffect(() => {
    for (const c of cards) {
      preloadAudio(c.audio_url);
      preloadAudio(c.example?.audio_url);
    }
  }, [cards]);

  return (
    <section data-testid="intro-card" className="space-y-4">
      <p className="text-sm text-hint">
        {t('player.intro_title')} ·{' '}
        {t('player.intro_counter', { current: index + 1, total: cards.length })}
      </p>
      <Card className="space-y-3 text-center">
        {card.image_url && (
          <img
            src={card.image_url}
            alt=""
            className="mx-auto max-h-40 rounded-btn"
            loading="lazy"
          />
        )}
        <p className="text-3xl font-bold" lang="en">
          {card.text_en}
        </p>
        <p className="text-hint">{card.ipa}</p>
        <AudioButton key={card.word_id} url={card.audio_url} autoPlay />
        <p className="text-title">{card.translations_ru.join(', ')}</p>
        {card.example && (
          <div className="rounded-btn bg-bg p-3 text-left">
            <p lang="en" className="font-semibold">
              {card.example.text_en}
            </p>
            <p className="text-hint">{card.example.text_ru}</p>
          </div>
        )}
      </Card>
      <MainAction
        text={t('common.next')}
        onClick={() => {
          if (index + 1 < cards.length) setIndex(index + 1);
          else onDone();
        }}
      />
    </section>
  );
}
