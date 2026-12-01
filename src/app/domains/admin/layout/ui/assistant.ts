import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { HttpClient } from '@angular/common/http';
import { Component, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTooltip } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { PartmanApiService } from '@/app/domains/admin/modules/partman/partman-api.service';

type CopilotProvider = 'gemini' | 'openai' | 'anthropic';

type CopilotAction =
  | {
      type: 'run_maintenance';
      label: string;
      parentTable?: string | null;
      analyze?: boolean;
    }
  | {
      type: 'partition_data';
      label: string;
      parentTable: string;
      loopCount?: number;
    }
  | {
      type: 'navigate';
      label: string;
      route: string;
    };

type CopilotStatusResponse = {
  configured: boolean;
  defaultProvider: CopilotProvider | null;
  availableProviders: CopilotProvider[];
};

type CopilotApiResponse = {
  reply: string;
  provider: CopilotProvider;
  model: string;
  suggestedActions: CopilotAction[];
};

type ChatMessage = {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  provider?: CopilotProvider;
  model?: string;
  suggestedActions?: CopilotAction[];
};

@Component({
  selector: 'assistant',
  host: {
    class: 'flex h-full w-full flex-col',
  },
  imports: [
    CdkTextareaAutosize,
    FormsModule,
    MatButtonModule,
    MatIcon,
    MatIconButton,
    MatProgressSpinner,
    MatSelectModule,
    MatSnackBarModule,
    MatTooltip,
  ],
  template: `
    <div class="flex h-full w-full flex-col">
      <!-- Header -->
      <div class="flex items-center gap-x-2 border-b px-4 py-3">
        <div class="flex min-w-0 flex-auto items-center gap-x-3">
          <mat-icon
            class="size-4.5 text-primary-600"
            svgIcon="sparkles"
          />
          <div class="truncate text-lg font-semibold tracking-tight">
            pg_partman Copilot
          </div>
        </div>

        @if (availableProviders().length > 0) {
          <mat-select
            class="w-28 text-xs"
            [ngModel]="selectedProvider()"
            (ngModelChange)="selectedProvider.set($event)"
          >
            @for (p of availableProviders(); track p) {
              <mat-option [value]="p">{{ providerLabel(p) }}</mat-option>
            }
          </mat-select>
        }

        <button
          class="text-neutral-500"
          matIconButton
          [matTooltip]="'Close'"
          (click)="closeRequested.emit()"
        >
          <mat-icon svgIcon="x" />
        </button>
      </div>

      <!-- Messages -->
      <div class="flex flex-auto flex-col gap-y-5 overflow-y-auto px-4 py-5">
        @if (statusLoaded() && !configured()) {
          <div
            class="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            No LLM API key configured. Add <code>GEMINI_API_KEY</code>,
            <code>OPENAI_API_KEY</code>, or <code>ANTHROPIC_API_KEY</code> to
            <code>.env</code> and restart the server.
          </div>
        }

        @if (messages().length === 0) {
          <div class="text-sm text-neutral-500 dark:text-neutral-400">
            Ask about your partition configs, retention policies, default
            partition alerts, or <code>create_parent</code> setup.
          </div>
        }

        @for (message of messages(); track message.id) {
          @if (message.role === 'user') {
            <div class="flex justify-end">
              <div
                class="max-w-[85%] rounded-xl bg-neutral-100 px-3 py-2 text-sm whitespace-pre-line dark:bg-neutral-700/50"
              >
                {{ message.content }}
              </div>
            </div>
          } @else {
            <div class="flex gap-x-3">
              <div
                class="flex size-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 dark:bg-neutral-700/50"
              >
                <mat-icon
                  class="size-3.5 text-primary-600"
                  svgIcon="sparkles"
                />
              </div>

              <div class="flex min-w-0 flex-auto flex-col gap-y-2.5">
                <div class="text-sm whitespace-pre-line">
                  {{ message.content }}
                </div>

                @if (message.suggestedActions?.length) {
                  <div class="flex flex-wrap gap-2 pt-1">
                    @for (action of message.suggestedActions; track $index) {
                      <button
                        mat-stroked-button
                        class="text-xs"
                        [disabled]="executingAction()"
                        (click)="executeAction(action)"
                      >
                        <mat-icon svgIcon="play" />
                        {{ action.label }}
                      </button>
                    }
                  </div>
                }

                @if (message.provider) {
                  <div class="text-[11px] text-neutral-400">
                    {{ providerLabel(message.provider) }} · {{ message.model }}
                  </div>
                }
              </div>
            </div>
          }
        }

        @if (sending()) {
          <div class="flex items-center gap-2 text-xs text-neutral-500">
            <mat-spinner diameter="16" />
            Thinking...
          </div>
        }
      </div>

      <!-- Composer -->
      <div class="px-4 pb-4">
        <div class="rounded-2xl border bg-white p-2 dark:bg-neutral-800">
          <textarea
            class="w-full resize-none border-0 bg-transparent px-2 py-2 text-sm outline-none"
            placeholder="Ask pg_partman Copilot..."
            rows="2"
            cdkTextareaAutosize
            cdkAutosizeMaxRows="6"
            [ngModel]="draft()"
            (ngModelChange)="draft.set($event)"
            (keydown.enter)="onEnter($event)"
          ></textarea>
          <div class="flex items-center justify-end gap-2 px-1 pt-1">
            <button
              mat-flat-button
              color="primary"
              [disabled]="sending() || !draft().trim() || !configured()"
              (click)="send()"
            >
              Send
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class Assistant {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly partmanApi = inject(PartmanApiService);
  private readonly snackBar = inject(MatSnackBar);

  readonly opened = input(false);
  readonly closeRequested = output();

  protected readonly statusLoaded = signal(false);
  protected readonly configured = signal(false);
  protected readonly availableProviders = signal<CopilotProvider[]>([]);
  protected readonly selectedProvider = signal<CopilotProvider | null>(null);
  protected readonly messages = signal<ChatMessage[]>([]);
  protected readonly draft = signal('');
  protected readonly sending = signal(false);
  protected readonly executingAction = signal(false);

  private nextId = 1;

  constructor() {
    effect(() => {
      if (this.opened() && !this.statusLoaded()) {
        this.loadStatus();
      }
    });
  }

  providerLabel(p: CopilotProvider): string {
    if (p === 'gemini') return 'Gemini';
    if (p === 'openai') return 'OpenAI';
    return 'Anthropic';
  }

  onEnter(event: Event): void {
    const ke = event as KeyboardEvent;
    if (!ke.shiftKey) {
      ke.preventDefault();
      this.send();
    }
  }

  send(): void {
    const text = this.draft().trim();
    if (!text || this.sending() || !this.configured()) return;

    const history = this.messages().map((m) => ({
      role: m.role,
      content: m.content,
    }));

    this.messages.update((list) => [
      ...list,
      { id: this.nextId++, role: 'user', content: text },
    ]);
    this.draft.set('');
    this.sending.set(true);

    this.http
      .post<CopilotApiResponse>('/api/copilot', {
        message: text,
        provider: this.selectedProvider(),
        activeTable: this.detectActiveTable(),
        history,
      })
      .subscribe({
        next: (res) => {
          this.sending.set(false);
          this.messages.update((list) => [
            ...list,
            {
              id: this.nextId++,
              role: 'assistant',
              content: res.reply,
              provider: res.provider,
              model: res.model,
              suggestedActions: res.suggestedActions,
            },
          ]);
        },
        error: (err) => {
          this.sending.set(false);
          this.messages.update((list) => [
            ...list,
            {
              id: this.nextId++,
              role: 'assistant',
              content: err?.error?.error ?? 'Copilot request failed.',
            },
          ]);
        },
      });
  }

  executeAction(action: CopilotAction): void {
    if (action.type === 'navigate') {
      this.router.navigateByUrl(action.route);
      return;
    }

    if (action.type === 'run_maintenance') {
      this.executingAction.set(true);
      this.partmanApi
        .runMaintenance({
          parentTable: action.parentTable ?? null,
          analyze: action.analyze ?? false,
          jobmon: true,
        })
        .subscribe({
          next: () => {
            this.executingAction.set(false);
            this.snackBar.open(
              action.parentTable
                ? `Maintenance completed for ${action.parentTable}`
                : 'Global maintenance completed',
              'Close',
              { duration: 4000 }
            );
          },
          error: (err) => {
            this.executingAction.set(false);
            this.snackBar.open(err?.error?.error ?? 'Maintenance failed', 'Close', {
              duration: 5000,
            });
          },
        });
      return;
    }

    if (action.type === 'partition_data') {
      this.executingAction.set(true);
      this.partmanApi
        .runPartitionData(action.parentTable, {
          loopCount: action.loopCount ?? 1,
        })
        .subscribe({
          next: () => {
            this.executingAction.set(false);
            this.snackBar.open(
              `Migrated default data batch for ${action.parentTable}`,
              'Close',
              { duration: 4000 }
            );
          },
          error: (err) => {
            this.executingAction.set(false);
            this.snackBar.open(err?.error?.error ?? 'Data migration failed', 'Close', {
              duration: 5000,
            });
          },
        });
    }
  }

  private loadStatus(): void {
    this.http.get<CopilotStatusResponse>('/api/copilot/status').subscribe({
      next: (status) => {
        this.statusLoaded.set(true);
        this.configured.set(status.configured);
        this.availableProviders.set(status.availableProviders);
        this.selectedProvider.set(status.defaultProvider);
      },
      error: () => {
        this.statusLoaded.set(true);
        this.configured.set(false);
      },
    });
  }

  private detectActiveTable(): string | null {
    const match = this.router.url.match(/^\/admin\/partitions\/([^/?#]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }
}
