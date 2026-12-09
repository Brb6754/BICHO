export function FieldError({ children, id }: { children?: string | null; id?: string }) {
  if (!children) return null;
  return (
    <p id={id} className="mt-1 text-xs text-error">
      {children}
    </p>
  );
}
