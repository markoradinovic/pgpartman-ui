import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

export type UndoConfirmDialogData = {
  parentTable: string;
  targetTable: string;
  loopCount: number;
  keepTable: boolean;
}

@Component({
  selector: 'app-undo-confirm-dialog',
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  template: `
    <h2 mat-dialog-title class="text-red-600 dark:text-red-400">Confirm Undo Partitioning</h2>
    <mat-dialog-content class="flex flex-col gap-4 pt-2">
      <p class="text-sm">
        This will run <span class="font-mono">undo_partition_proc()</span> on
        <strong class="font-mono">{{ data.parentTable }}</strong>
        (target_table={{ data.targetTable || 'NULL' }}, loop_count={{ data.loopCount }}, keep_table={{ data.keepTable }}).
      </p>
      <p class="text-xs text-neutral-500">
        Type <span class="font-mono font-semibold">{{ data.parentTable }}</span> to confirm:
      </p>
      <mat-form-field appearance="outline" class="w-full">
        <mat-label>Parent Table Name</mat-label>
        <input
          matInput
          [ngModel]="typedName()"
          (ngModelChange)="typedName.set($event)"
          [placeholder]="data.parentTable"
        />
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-stroked-button mat-dialog-close>Cancel</button>
      <button
        mat-flat-button
        color="warn"
        [disabled]="typedName() !== data.parentTable"
        (click)="dialogRef.close(true)"
      >
        Execute Undo Batch
      </button>
    </mat-dialog-actions>
  `,
})
export class UndoConfirmDialogComponent {
  protected readonly dialogRef = inject(MatDialogRef<UndoConfirmDialogComponent>);
  protected readonly data = inject<UndoConfirmDialogData>(MAT_DIALOG_DATA);
  protected readonly typedName = signal('');
}
