// If a screen breaks, say so and offer to load the game again, instead of leaving an empty page.
import { Component, type ReactNode } from 'react';
import { explain, Loading } from './Loading';

export class Rescue extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { error: explain(e) }; }
  render() { return this.state.error ? <Loading world={null} stage="fetch" done={0} error={this.state.error} leaving={false} /> : this.props.children; }
}
