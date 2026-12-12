import { Input, truncateToWidth, type Component } from "@earendil-works/pi-tui";
import { panelFooter, panelHeader } from "./format.ts";
import { SecretInput } from "./secret.ts";

export interface InputOverlayOptions {
  title: string;
  initial?: string;
  hint: string;
  mask?: boolean;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

export class InputOverlay implements Component {
  private readonly input: Input | SecretInput;
  private readonly title: string;
  private readonly hint: string;

  constructor(options: InputOverlayOptions) {
    this.title = options.title;
    this.hint = options.hint;
    if (options.mask) {
      const secret = new SecretInput(options.initial ?? "");
      secret.onSubmit = options.onSubmit;
      secret.onEscape = options.onCancel;
      this.input = secret;
    } else {
      const input = new Input({ prompt: "> " });
      input.setValue(options.initial ?? "");
      input.onSubmit = options.onSubmit;
      input.onEscape = options.onCancel;
      this.input = input;
    }
  }

  get focused(): boolean {
    return this.input.focused;
  }

  set focused(focused: boolean) {
    this.input.focused = focused;
  }

  handleInput(data: string): void {
    this.input.handleInput(data);
  }

  invalidate(): void {
    this.input.invalidate();
  }

  render(width: number): string[] {
    return [
      ...panelHeader(this.title, width),
      ...this.input.render(width),
      ...panelFooter(this.hint, width),
    ].map((line) => truncateToWidth(line, width));
  }
}
