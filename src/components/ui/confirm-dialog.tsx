import type { ReactElement } from "react";
import { useState } from "react";

import { Button } from "./button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "./dialog";

export function ConfirmDialog({
  trigger,
  title,
  description,
  action,
  onConfirm,
}: {
  trigger: ReactElement;
  title: string;
  description: string;
  action: string;
  onConfirm: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) {
          setOpen(value);
          setFailed(false);
        }
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogPopup
        className="ph-no-capture ph-mask max-w-sm"
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
          {failed && (
            <p role="alert" className="text-destructive-foreground text-sm">
              Couldn’t make that change. Try again.
            </p>
          )}
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={pending} />}>
            Cancel
          </DialogClose>
          <Button
            variant="destructive"
            loading={pending}
            onClick={async () => {
              setPending(true);
              setFailed(false);
              try {
                await onConfirm();
                setOpen(false);
              } catch {
                setFailed(true);
              } finally {
                setPending(false);
              }
            }}
          >
            {action}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
