"""DNA Pro Plans Lead Bot - desktop window.

Double-click to open. "Find new leads" runs the lead finder; the list, your
statuses and the Excel file are kept in Documents/DNA Lead Bot.
"""
import csv
import json
import os
import queue
import shutil
import subprocess
import sys
import threading
import tkinter as tk
import webbrowser
from tkinter import messagebox, ttk

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import find_leads as fl  # noqa: E402

DATA = os.path.join(os.path.expanduser("~"), "Documents", "DNA Lead Bot")
LEADS = os.path.join(DATA, "leads.json")
STATUS = os.path.join(DATA, "status.json")
EXCEL = os.path.join(DATA, "DNA leads.csv")
STATUSES = ["new", "contacted", "replied", "meeting booked", "client", "not a fit"]
COLUMNS = [("fit", "Score", 55, "center"), ("company", "Name", 270, "w"), ("sector", "Sector", 130, "w"),
           ("segment", "Type", 150, "w"), ("likely_round", "Round", 80, "w"), ("location", "Location", 160, "w"),
           ("signal_date", "Date", 90, "center"), ("full_name", "Contact", 150, "w"), ("status", "Status", 100, "w")]


def lead_key(lead):
    return fl.name_key(lead["company"]) + "|" + lead.get("full_name", "").lower()


def open_path(path):
    if sys.platform.startswith("win"):
        os.startfile(path)  # noqa: S606
    elif sys.platform == "darwin":
        subprocess.Popen(["open", path])
    else:
        subprocess.Popen(["xdg-open", path])


class QueueWriter:
    """Sends the finder's progress lines to the window."""
    def __init__(self, q):
        self.q = q

    def write(self, text):
        for line in text.splitlines():
            if line.strip():
                self.q.put(("msg", line.strip()))

    def flush(self):
        pass


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("DNA Lead Bot")
        self.geometry("1300x760")
        self.minsize(900, 520)
        os.makedirs(DATA, exist_ok=True)
        bundled = os.path.join(HERE, "out", "leads.json")
        if not os.path.exists(LEADS) and os.path.exists(bundled):
            shutil.copy(bundled, LEADS)  # start with the list that came in the download
        self.leads, self.statuses, self.rows = [], {}, {}
        self.sort_col, self.sort_desc = "fit", True
        self.q, self.busy = queue.Queue(), False
        self.build()
        self.load()
        self.after(150, self.poll)

    # ----- layout -----
    def build(self):
        top = ttk.Frame(self, padding=(8, 8, 8, 4))
        top.pack(fill="x")
        self.find_btn = ttk.Button(top, text="Find new leads", command=self.find)
        self.find_btn.pack(side="left")
        ttk.Button(top, text="Open in Excel", command=self.open_excel).pack(side="left", padx=6)
        ttk.Button(top, text="Open folder", command=lambda: open_path(DATA)).pack(side="left")
        self.new_only = tk.BooleanVar()
        ttk.Checkbutton(top, text="New from last search only", variable=self.new_only, command=self.refresh).pack(side="right")
        self.tier = tk.StringVar(value="All tiers")
        tier = ttk.Combobox(top, textvariable=self.tier, values=["All tiers", "A", "B", "C", "D"], width=9, state="readonly")
        tier.pack(side="right", padx=8)
        tier.bind("<<ComboboxSelected>>", lambda e: self.refresh())
        self.search = tk.StringVar()
        self.search.trace_add("write", lambda *a: self.refresh())
        ttk.Entry(top, textvariable=self.search, width=28).pack(side="right")
        ttk.Label(top, text="Search:").pack(side="right", padx=(0, 4))

        mid = ttk.Frame(self, padding=(8, 0))
        mid.pack(fill="both", expand=True)
        self.tree = ttk.Treeview(mid, columns=[c[0] for c in COLUMNS], show="headings", selectmode="browse")
        for key, label, width, anchor in COLUMNS:
            self.tree.heading(key, text=label, command=lambda k=key: self.sort_by(k))
            self.tree.column(key, width=width, anchor=anchor, stretch=key == "company")
        bar = ttk.Scrollbar(mid, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=bar.set)
        self.tree.pack(side="left", fill="both", expand=True)
        bar.pack(side="left", fill="y")
        self.tree.bind("<<TreeviewSelect>>", self.show_detail)
        self.tree.bind("<Double-1>", lambda e: self.open_link("source_url"))

        bottom = ttk.Frame(self, padding=8)
        bottom.pack(fill="x")
        self.detail = tk.Text(bottom, height=11, wrap="word", relief="flat", background=self.cget("background"))
        self.detail.pack(side="left", fill="both", expand=True)
        self.detail.insert("1.0", "Select a row to see why it is on the list.")
        self.detail.configure(state="disabled")
        side = ttk.Frame(bottom, padding=(10, 0, 0, 0))
        side.pack(side="left", fill="y")
        ttk.Label(side, text="Status").pack(anchor="w")
        self.status_var = tk.StringVar()
        box = ttk.Combobox(side, textvariable=self.status_var, values=STATUSES, width=18, state="readonly")
        box.pack(anchor="w", pady=(0, 8))
        box.bind("<<ComboboxSelected>>", self.set_status)
        for text, field in [("Open source page", "source_url"), ("Company LinkedIn", "company_linkedin"),
                            ("Contact LinkedIn", "founder_linkedin"), ("Website", "website")]:
            ttk.Button(side, text=text, width=20, command=lambda f=field: self.open_link(f)).pack(anchor="w", pady=1)
        ttk.Button(side, text="Copy email", width=20, command=self.copy_email).pack(anchor="w", pady=1)

        foot = ttk.Frame(self, padding=(8, 0, 8, 8))
        foot.pack(fill="x")
        self.msg = tk.StringVar(value=f"Your list is saved in {DATA}")
        ttk.Label(foot, textvariable=self.msg).pack(side="left")
        self.progress = ttk.Progressbar(foot, mode="indeterminate", length=140)
        self.progress.pack(side="right")

    # ----- data -----
    def load(self):
        try:
            self.leads = json.load(open(LEADS, encoding="utf-8"))
        except Exception:  # noqa: BLE001
            self.leads = []
        try:
            self.statuses = json.load(open(STATUS, encoding="utf-8"))
        except Exception:  # noqa: BLE001
            self.statuses = {}
        self.refresh()
        if not self.leads:
            self.msg.set('No leads yet. Click "Find new leads" to start (the first search takes about 10 minutes).')

    def status_of(self, lead):
        return self.statuses.get(lead_key(lead), "new")

    def visible(self):
        words = self.search.get().lower().split()
        out = []
        for lead in self.leads:
            if self.new_only.get() and not lead.get("new"):
                continue
            if self.tier.get() in "ABCD" and lead.get("tier") != self.tier.get():
                continue
            text = " ".join(str(lead.get(k, "")) for k in ("company", "sector", "segment", "location", "full_name", "signal", "likely_round")).lower()
            if all(w in text for w in words):
                out.append(lead)
        key = self.sort_col
        out.sort(key=lambda r: (self.status_of(r) if key == "status" else r.get(key) or 0 if key == "fit" else str(r.get(key, "")).lower()),
                 reverse=self.sort_desc)
        return out

    def refresh(self):
        self.tree.delete(*self.tree.get_children())
        self.rows = {}
        shown = self.visible()
        for lead in shown:
            values = [self.status_of(lead) if k == "status" else lead.get(k, "") for k, *_ in COLUMNS]
            self.rows[self.tree.insert("", "end", values=values)] = lead
        if not self.busy:
            self.msg.set(f"{len(shown):,} of {len(self.leads):,} leads shown. Your list is saved in {DATA}")

    def sort_by(self, key):
        self.sort_desc = not self.sort_desc if self.sort_col == key else key == "fit"
        self.sort_col = key
        self.refresh()

    def selected(self):
        sel = self.tree.selection()
        return self.rows.get(sel[0]) if sel else None

    def show_detail(self, _=None):
        lead = self.selected()
        if not lead:
            return
        contact = lead.get("full_name") or "No named contact yet"
        if lead.get("title"):
            contact += f" ({lead['title']})"
        email = f"{lead['email']}  [{lead.get('email_status', '')}]" if lead.get("email") else "not found"
        text = (f"{lead['company']}   |   Tier {lead.get('tier', '?')}, score {lead.get('fit', '?')}   |   {lead.get('source', '')}\n\n"
                f"Signal:  {lead.get('signal', '')}\n\n"
                f"Offer:  {lead.get('offer', '')}\n"
                f"Why:  {lead.get('why', '')}\n\n"
                f"Contact:  {contact}\nEmail:  {email}\n"
                f"About:  {lead.get('description', '')}")
        self.detail.configure(state="normal")
        self.detail.delete("1.0", "end")
        self.detail.insert("1.0", text)
        self.detail.configure(state="disabled")
        self.status_var.set(self.status_of(lead))

    def set_status(self, _=None):
        lead = self.selected()
        if not lead:
            return
        self.statuses[lead_key(lead)] = self.status_var.get()
        json.dump(self.statuses, open(STATUS, "w", encoding="utf-8"))
        item = self.tree.selection()[0]
        self.tree.set(item, "status", self.status_var.get())

    def open_link(self, field):
        lead = self.selected()
        if lead and lead.get(field):
            webbrowser.open(lead[field])
        elif lead:
            self.msg.set("This lead has no link of that kind.")

    def copy_email(self):
        lead = self.selected()
        if lead and lead.get("email"):
            self.clipboard_clear()
            self.clipboard_append(lead["email"])
            self.msg.set(f"Copied {lead['email']}")
        elif lead:
            self.msg.set("No email found for this lead.")

    def open_excel(self):
        if not self.leads:
            self.msg.set("Nothing to open yet.")
            return
        fields = ["status"] + fl.FIELDS
        try:
            with open(EXCEL, "w", newline="", encoding="utf-8-sig") as f:
                w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
                w.writeheader()
                for lead in self.visible():
                    w.writerow(dict(lead, status=self.status_of(lead)))
        except PermissionError:
            messagebox.showwarning("DNA Lead Bot", "The Excel file is already open. Close it in Excel and try again.")
            return
        open_path(EXCEL)

    # ----- search -----
    def find(self):
        if self.busy:
            return
        self.busy = True
        self.find_btn.configure(state="disabled")
        self.progress.start(12)
        self.msg.set("Searching. The first search takes about 10 minutes...")
        threading.Thread(target=self.work, daemon=True).start()

    def work(self):
        old_out, old_err = sys.stdout, sys.stderr
        sys.stdout = sys.stderr = QueueWriter(self.q)
        try:
            fl.OUT = DATA
            fl.CACHE = os.path.join(DATA, "cache")
            fl.main([])
            self.q.put(("done", None))
        except Exception as e:  # noqa: BLE001
            self.q.put(("error", f"{type(e).__name__}: {e}"))
        finally:
            sys.stdout, sys.stderr = old_out, old_err

    def poll(self):
        try:
            while True:
                kind, text = self.q.get_nowait()
                if kind == "msg":
                    self.msg.set(text[:150])
                else:
                    self.busy = False
                    self.progress.stop()
                    self.find_btn.configure(state="normal")
                    if kind == "done":
                        self.load()
                        new = sum(1 for lead in self.leads if lead.get("new"))
                        self.msg.set(f"Search finished: {len(self.leads):,} leads, {new:,} new. Saved in {DATA}")
                    else:
                        self.msg.set("Search stopped: " + text[:140])
                        messagebox.showerror("DNA Lead Bot", "The search stopped with an error:\n\n" + text +
                                             "\n\nCheck your internet connection and try again.")
        except queue.Empty:
            pass
        self.after(150, self.poll)


if __name__ == "__main__":
    try:
        App().mainloop()
    except Exception as e:  # noqa: BLE001
        messagebox.showerror("DNA Lead Bot", f"Could not start:\n\n{type(e).__name__}: {e}")
