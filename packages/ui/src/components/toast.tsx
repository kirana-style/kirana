"use client"

import * as React from "react"
import { Toast as ToastPrimitive, createToaster } from "@kirana-ui/react/toast"
import type {
  ToastOptions as KiranaOptions,
  ToastRecord,
  Toaster as KiranaToaster,
} from "@kirana-ui/react/toast"
import { props as styleProps } from "@kirana-style/core"

import { Button } from "./button"
import type { Sx } from "@workspace/ui/lib/kirana/sx"
import { toast as styles } from "./toast.styles"
import { HugeiconsIcon } from "@hugeicons/react"
import Alert02Icon from "@hugeicons/core-free-icons/Alert02Icon"
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon"
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon"
import InformationCircleIcon from "@hugeicons/core-free-icons/InformationCircleIcon"
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon"
import MultiplicationSignCircleIcon from "@hugeicons/core-free-icons/MultiplicationSignCircleIcon"

type ToastOptions = {
  id?: string
  title?: React.ReactNode
  description?: React.ReactNode
  type?: string
  timeout?: number
  priority?: "low" | "high"
  actionProps?: {
    children?: React.ReactNode
    onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void
  }
  onClose?: () => void
  data?: unknown
}

function optionsOf(options: ToastOptions): KiranaOptions & { id?: string } {
  const { priority, actionProps, onClose, ...rest } = options
  return {
    ...rest,
    priority:
      priority === undefined
        ? undefined
        : priority === "high"
          ? "assertive"
          : "polite",
    action: actionProps && {
      label: actionProps.children,
      onAction: (details) => {
        details.cancel()
        actionProps.onClick?.(
          details.event as unknown as React.MouseEvent<HTMLButtonElement>
        )
      },
    },
    onClose: onClose && (() => onClose()),
  }
}

type PromiseMessage<Value> =
  | React.ReactNode
  | ToastOptions
  | ((value: Value) => React.ReactNode | ToastOptions)

function messageOf<Value>(message: PromiseMessage<Value>) {
  const one = (value: React.ReactNode | ToastOptions) =>
    typeof value === "object" && value !== null && !React.isValidElement(value)
      ? optionsOf(value as ToastOptions)
      : { title: value as React.ReactNode }
  return typeof message === "function"
    ? (value: Value) => one(message(value))
    : one(message)
}

function createToastManager(
  toaster: KiranaToaster = createToaster({ limit: 3 })
) {
  return {
    toaster,
    add: (options: ToastOptions) => toaster.add(optionsOf(options)),
    update: (id: string, options: ToastOptions) =>
      toaster.update(id, optionsOf(options)),
    close: (id?: string) => toaster.dismiss(id),
    promise<Value>(
      promise: Promise<Value>,
      messages: {
        loading: React.ReactNode | ToastOptions
        success?: PromiseMessage<Value>
        error?: PromiseMessage<unknown>
      }
    ) {
      return toaster.promise(promise, {
        loading: messageOf(messages.loading),
        success: messages.success ? messageOf(messages.success) : "",
        error: messages.error ? messageOf(messages.error) : "",
      } as Parameters<KiranaToaster["promise"]>[1])
    },
  }
}

type ToastManager = ReturnType<typeof createToastManager>

const toast = createToastManager()
const ManagerContext = React.createContext<ToastManager>(toast)

function ToastProvider({
  toastManager = toast,
  children,
}: {
  toastManager?: ToastManager
  children?: React.ReactNode
}) {
  return <ManagerContext value={toastManager}>{children}</ManagerContext>
}

function ToastPortal({ children }: { children?: React.ReactNode }) {
  return <>{children}</>
}

function ToastViewport({
  sx,
  children,
  ...props
}: Omit<
  React.ComponentProps<typeof ToastPrimitive.Viewport>,
  "className" | "toaster" | "children"
> & {
  sx?: Sx
  children?: (toast: ToastRecord) => React.ReactNode
}) {
  const manager = React.use(ManagerContext)
  return (
    <ToastPrimitive.Viewport
      data-slot="toast-viewport"
      toaster={manager.toaster}
      {...props}
      {...styleProps(styles.viewport, sx)}
    >
      {children && <ToastPrimitive.List>{children}</ToastPrimitive.List>}
    </ToastPrimitive.Viewport>
  )
}

function Toast({
  sx,
  ...props
}: Omit<React.ComponentProps<typeof ToastPrimitive.Root>, "className"> & {
  sx?: Sx
}) {
  return (
    <ToastPrimitive.Root
      data-slot="toast"
      {...props}
      {...styleProps(styles.root, sx)}
    />
  )
}

function ToastContent({
  sx,
  ...props
}: Omit<React.ComponentProps<typeof ToastPrimitive.Content>, "className"> & {
  sx?: Sx
}) {
  return (
    <ToastPrimitive.Content
      data-slot="toast-content"
      {...props}
      {...styleProps(styles.content, sx)}
    />
  )
}

function ToastTitle({
  sx,
  ...props
}: Omit<React.ComponentProps<typeof ToastPrimitive.Title>, "className"> & {
  sx?: Sx
}) {
  return (
    <ToastPrimitive.Title
      data-slot="toast-title"
      {...props}
      {...styleProps(styles.title, sx)}
    />
  )
}

function ToastDescription({
  sx,
  ...props
}: Omit<
  React.ComponentProps<typeof ToastPrimitive.Description>,
  "className"
> & {
  sx?: Sx
}) {
  return (
    <ToastPrimitive.Description
      data-slot="toast-description"
      {...props}
      {...styleProps(styles.description, sx)}
    />
  )
}

function ToastAction({
  sx,
  render,
  ...props
}: Omit<React.ComponentProps<typeof ToastPrimitive.Action>, "className"> & {
  sx?: Sx
}) {
  return (
    <ToastPrimitive.Action
      data-slot="toast-action"
      render={
        render ?? (
          <Button variant="outline" size="sm" sx={[styles.action, sx]} />
        )
      }
      {...props}
    />
  )
}

function ToastClose({
  sx,
  children,
  render,
  ...props
}: Omit<React.ComponentProps<typeof ToastPrimitive.Close>, "className"> & {
  sx?: Sx
}) {
  return (
    <ToastPrimitive.Close
      data-slot="toast-close"
      aria-label="Close toast"
      render={
        render ?? (
          <Button variant="ghost" size="icon-sm" sx={[styles.close, sx]} />
        )
      }
      {...props}
    >
      {children ?? (
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />
      )}
    </ToastPrimitive.Close>
  )
}

function ToastIcon({ type }: { type: string | undefined }) {
  let icon: React.ReactNode = null
  if (type === "success") {
    icon = (
      <HugeiconsIcon
        icon={CheckmarkCircle02Icon}
        strokeWidth={2}
        {...styleProps(styles.iconSuccess)}
        aria-hidden="true"
      />
    )
  }
  if (type === "info") {
    icon = (
      <HugeiconsIcon
        icon={InformationCircleIcon}
        strokeWidth={2}
        {...styleProps(styles.iconInfo)}
        aria-hidden="true"
      />
    )
  }
  if (type === "warning") {
    icon = (
      <HugeiconsIcon
        icon={Alert02Icon}
        strokeWidth={2}
        {...styleProps(styles.iconWarning)}
        aria-hidden="true"
      />
    )
  }
  if (type === "error") {
    icon = (
      <HugeiconsIcon
        icon={MultiplicationSignCircleIcon}
        strokeWidth={2}
        {...styleProps(styles.iconError)}
        aria-hidden="true"
      />
    )
  }
  if (type === "loading") {
    icon = (
      <HugeiconsIcon
        icon={Loading03Icon}
        strokeWidth={2}
        {...styleProps(styles.iconLoading)}
        aria-hidden="true"
      />
    )
  }
  if (!icon) {
    return null
  }
  return (
    <span data-slot="toast-icon" sx={styles.icon}>
      {icon}
    </span>
  )
}

function ToastItem({ item }: { item: ToastRecord }) {
  return (
    <Toast toast={item}>
      <ToastContent>
        <ToastIcon type={item.type} />
        <div sx={styles.body}>
          {item.title !== undefined && <ToastTitle />}
          {item.description !== undefined && <ToastDescription />}
        </div>
        {item.action && <ToastAction />}
        <ToastClose />
      </ToastContent>
    </Toast>
  )
}

function Toaster({
  children,
  toastManager = toast,
}: {
  children?: React.ReactNode
  toastManager?: ToastManager
}) {
  return (
    <ToastProvider toastManager={toastManager}>
      {children}
      <ToastPortal>
        <ToastViewport>
          {(item) => <ToastItem key={item.id} item={item} />}
        </ToastViewport>
      </ToastPortal>
    </ToastProvider>
  )
}

const useToastManager = () => React.use(ManagerContext)

export {
  Toaster,
  Toast,
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastPortal,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  createToastManager,
  toast,
  useToastManager,
}
