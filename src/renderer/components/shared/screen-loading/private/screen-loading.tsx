import type { FC } from 'react';

import { Spinner } from '@renderer/components/ui/spinner';

/**
 * The loading state a screen renders while waiting for its initial data: a
 * centered {@link Spinner} filling the screen's area. Every screen uses this
 * same component so loading looks identical across the app.
 *
 * @returns The rendered loading section.
 */
export const ScreenLoading: FC = () => {
  return (
    <section className="flex h-full items-center justify-center">
      <Spinner size={24} />
    </section>
  );
};
