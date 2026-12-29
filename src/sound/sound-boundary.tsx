import * as React from "react";

/** Une panne du son ne doit pas emporter la table : il se tait, c'est tout. */
export class SoundBoundary extends React.Component<{}, { hasFailed: boolean }> {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    return this.state.hasFailed ? null : this.props.children;
  }
}
