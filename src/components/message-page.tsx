/** Full page that says what happened and offers one way out (US-17.2): unknown address, unexpected error. */
export function MessagePage({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-[2rem] leading-tight">{title}</h1>
        <p className="text-muted-foreground">{text}</p>
      </header>
      {children}
    </main>
  );
}
