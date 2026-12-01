import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { PartmanApiService } from '../../partman-api.service';
import { CandidateTable } from '../../partman.types';

@Component({
  selector: 'app-partman-create-parent',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
  ],
  templateUrl: './create-parent.component.html',
})
export class CreateParentComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(PartmanApiService);
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly candidates = signal<CandidateTable[]>([]);
  protected readonly selectedCandidateColumns = signal<string[]>([]);
  protected readonly submitting = signal(false);

  protected readonly form = this.fb.nonNullable.group({
    parentTable: ['', [Validators.required, Validators.pattern(/^[a-zA-Z_][a-zA-Z0-9_]*\.[a-zA-Z_][a-zA-Z0-9_]*$/)]],
    control: ['', [Validators.required, Validators.pattern(/^[a-zA-Z_][a-zA-Z0-9_]*$/)]],
    type: ['range' as 'range' | 'list', Validators.required],
    interval: ['1 day', Validators.required],
    premake: [4, [Validators.required, Validators.min(1)]],
    startPartition: [''],
    defaultTable: [true],
  });

  ngOnInit(): void {
    this.api.getCandidateTables().subscribe({
      next: (list) => this.candidates.set(list),
      error: () => this.candidates.set([]),
    });
  }

  onCandidateSelected(parentTable: string): void {
    const candidate = this.candidates().find((c) => c.parentTable === parentTable);
    if (!candidate) return;
    this.form.patchValue({
      parentTable: candidate.parentTable,
      type: candidate.strategy === 'list' ? 'list' : 'range',
    });
    this.selectedCandidateColumns.set(candidate.columns);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    const val = this.form.getRawValue();

    this.api
      .createParent({
        parentTable: val.parentTable,
        control: val.control,
        type: val.type,
        interval: val.interval,
        premake: val.premake,
        startPartition: val.startPartition.trim() || null,
        defaultTable: val.defaultTable,
      })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.snackBar.open(`Partition set created for ${val.parentTable}`, 'Close', {
            duration: 4000,
          });
          this.router.navigate(['/admin/partitions', val.parentTable]);
        },
        error: (err) => {
          this.submitting.set(false);
          this.snackBar.open(
            err?.error?.error ?? 'Failed to call create_parent',
            'Close',
            { duration: 6000 }
          );
        },
      });
  }
}
