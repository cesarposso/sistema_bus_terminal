import { Link, Outlet } from 'react-router-dom';

export function Layout() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-4 px-4 py-3 text-sm">
          <Link to="/" className="font-semibold">
            Bus Terminal
          </Link>
          <Link
            to="/buscar"
            className="text-muted-foreground hover:text-foreground"
          >
            Buscar
          </Link>
          <Link
            to="/asientos"
            className="text-muted-foreground hover:text-foreground"
          >
            Asientos
          </Link>
          <Link
            to="/compra"
            className="text-muted-foreground hover:text-foreground"
          >
            Compra
          </Link>
          <Link
            to="/pago"
            className="text-muted-foreground hover:text-foreground"
          >
            Pago
          </Link>
          <Link
            to="/confirmacion"
            className="text-muted-foreground hover:text-foreground"
          >
            Confirmación
          </Link>
          <Link
            to="/login"
            className="text-muted-foreground hover:text-foreground"
          >
            Login
          </Link>
          <Link
            to="/panel"
            className="text-muted-foreground hover:text-foreground"
          >
            Panel
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
