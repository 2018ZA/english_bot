import type { DailyPlanStep, StartSessionRequest } from '@english-bot/api-contract/client';
import { useNavigate } from 'react-router';
import { useStartSession } from '../api/queries';
import { useToast } from '../components/ui';
import { errorMessage } from '../i18n';

/** Шаг плана дня → запрос старта урока (FE-05). */
export function planStepToRequest(step: DailyPlanStep): StartSessionRequest {
  switch (step.step) {
    case 'review':
      return { kind: 'review' };
    case 'words':
      return {
        kind: 'words',
        topic_id: step.topic_id,
        count: Math.min(15, Math.max(1, step.count)),
      };
    case 'grammar':
      return { kind: 'grammar', lesson_id: step.lesson_id };
    case 'grammar_review':
      return { kind: 'grammar_review', section_id: step.section_id };
  }
}

/** Запуск урока и переход в плеер; ошибки — тостом с локализованным текстом. */
export function useLaunchLesson() {
  const start = useStartSession();
  const navigate = useNavigate();
  const toast = useToast((s) => s.show);
  return {
    pending: start.isPending,
    launch(req: StartSessionRequest) {
      start.mutate(req, {
        onSuccess: () => navigate('/lesson'),
        onError: (error) => toast(errorMessage(error)),
      });
    },
  };
}
