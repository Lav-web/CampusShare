
function Header() {
  return (
    <header className="topbar">
      <div>
        <p className="breadcrumb">Workspace / Dashboard</p>
        <h1>Dashboard</h1>
      </div>

      <div className="topbar-right">
        <span className="status-dot"></span>
        <span>Campus inventory</span>
        <div className="avatar">S</div>
      </div>
    </header>
  );
}

export default Header;
