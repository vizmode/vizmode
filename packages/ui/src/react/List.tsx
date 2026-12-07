/**
 * A list of rows, as a share sheet lists what it offers: each row an
 * icon in its tile, a label with a line beneath if it needs one, and at
 * its end where it leads (a state, a chevron one level in, a download).
 * A row is a button, a link, or, when it holds a control of its own (a
 * job under way, with Stop), a row that is not itself pressed.
 */

import { ChevronRight } from "lucide-react";
import type { ReactNode, Ref } from "react";

export function List(props: {
  /** What the rows are, for a screen reader: "More ways to share". */
  readonly label: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <ul
      className={
        props.className === undefined ? "vm-list" : `vm-list ${props.className}`
      }
      aria-label={props.label}
    >
      {props.children}
    </ul>
  );
}

export interface ListRowProps {
  readonly icon: ReactNode;
  /** The icon's tile in a tone: success once something is done. */
  readonly iconTone?: "success";
  readonly label: ReactNode;
  /** A line beneath the label; in the attention tone if it says what went wrong. */
  readonly hint?: ReactNode;
  readonly hintTone?: "attention";
  /** What the row's end says: a state, or an icon for what pressing does. */
  readonly end?: ReactNode;
  /** Leads one level in: a chevron at its end. */
  readonly leads?: boolean;
  readonly disabled?: boolean;
  /** A button row: what pressing it does. */
  readonly onClick?: () => void;
  /** A link row: where it goes, and a file's name if it downloads one. */
  readonly href?: string;
  readonly download?: string | true;
  /** A link row that opens a page of its own, in a new tab. */
  readonly newTab?: boolean;
  /** A row not itself pressed: the control it holds, at its end. */
  readonly action?: ReactNode;
  /** Beneath the label, before the hint: a bar of how far. */
  readonly children?: ReactNode;
  /** The row itself, to move the focus to it. */
  readonly rowRef?: Ref<HTMLElement>;
}

export function ListRow(props: ListRowProps) {
  const body = (
    <>
      <span className="vm-list-icon" data-tone={props.iconTone}>
        {props.icon}
      </span>
      <span className="vm-list-text">
        {props.label}
        {props.children}
        {props.hint !== undefined && props.hint !== null && (
          <span className="vm-hint" data-tone={props.hintTone}>
            {props.hint}
          </span>
        )}
      </span>
      {props.action}
      {(props.end !== undefined || props.leads === true) && (
        <span className="vm-list-end">
          {props.end}
          {props.leads === true && props.disabled !== true && (
            <ChevronRight aria-hidden />
          )}
        </span>
      )}
    </>
  );
  if (props.href !== undefined) {
    return (
      <li>
        <a
          ref={props.rowRef as Ref<HTMLAnchorElement>}
          className="vm-list-row"
          href={props.href}
          {...(props.download === undefined
            ? {}
            : { download: props.download })}
          {...(props.newTab === true
            ? { target: "_blank", rel: "noopener noreferrer" }
            : {})}
        >
          {body}
        </a>
      </li>
    );
  }
  if (props.onClick !== undefined) {
    return (
      <li>
        <button
          ref={props.rowRef as Ref<HTMLButtonElement>}
          type="button"
          className="vm-list-row"
          disabled={props.disabled ?? false}
          onClick={props.onClick}
        >
          {body}
        </button>
      </li>
    );
  }
  return (
    <li>
      <div
        ref={props.rowRef as Ref<HTMLDivElement>}
        className="vm-list-row"
        data-static=""
      >
        {body}
      </div>
    </li>
  );
}
