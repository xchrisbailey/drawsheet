import { AlertTriangleIcon, CheckCircle2Icon, UploadIcon, XCircleIcon } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "#/components/ui/button.tsx";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldDescription, FieldLabel } from "#/components/ui/field.tsx";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "#/components/ui/segmented-control.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import {
  commitBulkImportPlayersFn,
  previewBulkImportPlayersFn,
} from "#/features/players/players.functions.ts";
import type { BulkImportPreview } from "#/features/players/players.server.ts";
import { formatPlayerGender } from "#/features/players/player-gender.ts";
import { toAppError } from "#/server/errors.ts";

const SAMPLE_PLACEHOLDER = [
  "Name, Email, Phone, Skill, Gender",
  "Alice Mercer, alice@example.com, 555-201-0001, 4.0, Woman",
  "Bob Carter, bob@example.com, , 3.5, ",
].join("\n");

export function BulkImportDialog({
  open,
  onOpenChange,
  leagueId,
  defaultIsSubList = false,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leagueId: string;
  defaultIsSubList?: boolean;
  onImported: () => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop />
      <DialogContent className="max-w-2xl">
        {open ? (
          <BulkImportBody
            key={`import-${String(defaultIsSubList)}`}
            leagueId={leagueId}
            defaultIsSubList={defaultIsSubList}
            onClose={() => onOpenChange(false)}
            onImported={onImported}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function BulkImportBody({
  leagueId,
  defaultIsSubList,
  onClose,
  onImported,
}: {
  leagueId: string;
  defaultIsSubList: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState("");
  const [isSubList, setIsSubList] = useState(defaultIsSubList);
  const [preview, setPreview] = useState<BulkImportPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function runPreview(textToPreview: string, targetSubList: boolean) {
    setErrorMessage(null);
    if (!textToPreview.trim()) {
      setPreview(null);
      setErrorMessage("Paste Player rows or choose a CSV file first.");
      return;
    }
    setPreviewing(true);
    try {
      const result = await previewBulkImportPlayersFn({
        data: {
          leagueId,
          rawText: textToPreview,
          isSubList: targetSubList,
        },
      });
      setPreview(result);
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setPreviewing(false);
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    try {
      const text = await file.text();
      setRawText(text);
      await runPreview(text, isSubList);
    } catch {
      setErrorMessage("Could not read that file. Try a plain UTF-8 .csv or .txt file.");
    }
  }

  async function handleCommit() {
    if (!preview || preview.summary.readyCount === 0) {
      return;
    }
    setErrorMessage(null);
    setCommitting(true);
    try {
      await commitBulkImportPlayersFn({
        data: {
          leagueId,
          rawText,
          isSubList,
        },
      });
      await onImported();
      onClose();
    } catch (error) {
      setErrorMessage(toAppError(error).message);
    } finally {
      setCommitting(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <DialogTitle>Bulk import Players</DialogTitle>
        <DialogDescription>
          Paste spreadsheet rows or upload a CSV (Name, Email, Phone, Skill, Gender). Preview
          duplicates and errors before importing.
        </DialogDescription>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-md border border-danger bg-danger-subtle px-3 py-2 text-callout text-danger-text"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="flex flex-col gap-4">
        <Field name="importTarget">
          <FieldLabel>Import destination</FieldLabel>
          <SegmentedControl
            value={isSubList ? "sub" : "roster"}
            onValueChange={(next) => {
              const nextSub = next === "sub";
              setIsSubList(nextSub);
            }}
          >
            <SegmentedControlIndicator />
            <SegmentedControlItem value="roster">Regular roster</SegmentedControlItem>
            <SegmentedControlItem value="sub">Sub List</SegmentedControlItem>
          </SegmentedControl>
        </Field>

        <Field name="rawImportText">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <FieldLabel className="mb-0">CSV or pasted rows</FieldLabel>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                className="sr-only"
                aria-label="Upload CSV file"
                onChange={handleFileChange}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Upload CSV
              </Button>
            </div>
          </div>
          <Textarea
            rows={6}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setPreview(null);
            }}
            placeholder={SAMPLE_PLACEHOLDER}
            className="font-mono text-caption"
          />
          <FieldDescription>
            Comma- or tab-separated columns in{" "}
            <span className="font-mono">Name, Email, Phone, Skill, Gender</span> order (header row
            optional). Gender accepts M, Man, Male, W, F, Woman or Female; leave it blank for Not
            set.
          </FieldDescription>
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={previewing || !rawText.trim()}
            onClick={() => runPreview(rawText, isSubList)}
          >
            {previewing ? "Checking rows…" : "Preview rows"}
          </Button>

          {preview ? (
            <div className="flex flex-wrap items-center gap-2 text-caption">
              <span className="rounded-full bg-success-subtle px-2.5 py-0.5 font-medium text-success-text font-mono tabular-nums">
                {preview.summary.readyCount} ready
              </span>
              {preview.summary.duplicateCount > 0 ? (
                <span className="rounded-full bg-warning-subtle px-2.5 py-0.5 font-medium text-warning-text font-mono tabular-nums">
                  {preview.summary.duplicateCount} duplicate
                </span>
              ) : null}
              {preview.summary.invalidCount > 0 ? (
                <span className="rounded-full bg-danger-subtle px-2.5 py-0.5 font-medium text-danger-text font-mono tabular-nums">
                  {preview.summary.invalidCount} invalid
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {preview ? (
          preview.rows.length === 0 ? (
            <div className="rounded-md border border-border bg-bg p-4 text-callout text-text-muted">
              No Player rows found after the header. Add at least one Player row to import.
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-md border border-border bg-bg divide-y divide-border">
              {preview.rows.map((row) => (
                <div
                  key={`${row.lineNumber}-${row.name}-${row.email ?? ""}-${row.phone ?? ""}`}
                  className="flex flex-col gap-1 px-3 py-2.5 text-callout"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-caption text-text-muted tabular-nums">
                        L{row.lineNumber}
                      </span>
                      <span className="truncate font-medium text-text">
                        {row.name || "Missing name"}
                      </span>
                      {row.skillLabel ? (
                        <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                          {row.skillLabel}
                        </span>
                      ) : null}
                      <span className="rounded-full bg-bg-subtle px-2 py-0.5 text-caption text-text-muted">
                        {formatPlayerGender(row.gender)}
                      </span>
                    </div>

                    {row.status === "ready" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success-subtle px-2 py-0.5 text-caption font-medium text-success-text">
                        <CheckCircle2Icon className="h-3 w-3" aria-hidden="true" />
                        Ready
                      </span>
                    ) : row.status === "invalid" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-danger-subtle px-2 py-0.5 text-caption font-medium text-danger-text">
                        <XCircleIcon className="h-3 w-3" aria-hidden="true" />
                        Invalid
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-warning-subtle px-2 py-0.5 text-caption font-medium text-warning-text">
                        <AlertTriangleIcon className="h-3 w-3" aria-hidden="true" />
                        Duplicate
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-caption text-text-muted">
                    {row.email ? <span>{row.email}</span> : null}
                    {row.phone ? <span className="font-mono">{row.phone}</span> : null}
                    {row.message ? (
                      <span
                        className={
                          row.status === "invalid" ? "text-danger-text" : "text-warning-text"
                        }
                      >
                        {row.message}
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : null}
      </div>

      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <DialogClose>Cancel</DialogClose>
        <Button
          type="button"
          disabled={!preview || preview.summary.readyCount === 0 || committing}
          onClick={handleCommit}
        >
          {committing
            ? "Importing…"
            : preview && preview.summary.readyCount > 0
              ? `Import ${preview.summary.readyCount} ${preview.summary.readyCount === 1 ? "Player" : "Players"}`
              : "Import Players"}
        </Button>
      </div>
    </>
  );
}
