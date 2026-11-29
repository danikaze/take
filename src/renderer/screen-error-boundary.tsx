import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import { log } from '@renderer/state/logs';
import type { ActiveScreen } from '@renderer/state/navigation';

type ScreenErrorBoundaryProps = {
  navigation: ActiveScreen;
  children: ReactNode;
};

type ScreenErrorBoundaryState = {
  navigation: ActiveScreen;
  failed: boolean;
};

/** Replaces a crashed screen while keeping the shell and shared stores mounted. */
export class ScreenErrorBoundary extends Component<
  ScreenErrorBoundaryProps,
  ScreenErrorBoundaryState
> {
  state: ScreenErrorBoundaryState = {
    navigation: this.props.navigation,
    failed: false,
  };

  static getDerivedStateFromProps(
    { navigation }: ScreenErrorBoundaryProps,
    state: ScreenErrorBoundaryState
  ): ScreenErrorBoundaryState | null {
    // Every navigation creates a new location, including a click on the active entry.
    return navigation === state.navigation
      ? null
      : { navigation, failed: false };
  }

  static getDerivedStateFromError(): Pick<ScreenErrorBoundaryState, 'failed'> {
    return { failed: true };
  }

  componentDidCatch(error: Error, { componentStack }: ErrorInfo): void {
    log.error(
      `The ${this.props.navigation.screen} screen crashed`,
      error,
      componentStack
    );
  }

  componentDidMount(): void {
    window.addEventListener('error', this.handleWindowError);
    window.addEventListener('unhandledrejection', this.showError);
  }

  componentWillUnmount(): void {
    window.removeEventListener('error', this.handleWindowError);
    window.removeEventListener('unhandledrejection', this.showError);
  }

  private handleWindowError = (event: Event): void => {
    if (event instanceof ErrorEvent) this.showError();
  };

  private showError = (): void => {
    this.setState({ failed: true });
  };

  private recover = (): void => {
    this.setState({ failed: false });
  };

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;

    return (
      <div className="flex min-h-full items-center justify-center p-4">
        <Card flush className="max-w-md">
          <div className="space-y-4 p-6 text-center">
            <div role="alert">
              <h1 className="text-lg font-semibold">
                Something unexpected happened
              </h1>
              <p className="mt-1 text-sm text-ink-soft">
                This screen ran into an error. Select Recover screen to try
                again, or use the left sidebar to open another screen.
              </p>
              <p className="mt-2 text-xs text-ink-soft">
                For more details, open Logs in the left sidebar.
              </p>
            </div>
            <Button onClick={this.recover}>Recover screen</Button>
          </div>
        </Card>
      </div>
    );
  }
}
