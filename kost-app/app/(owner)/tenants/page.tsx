"use client";

import { useState, useEffect, useCallback } from "react";
import { Tenant, RoomWithActiveTenant } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Plus,
  Pencil,
  Trash2,
  Users,
  UserCheck,
  UserX,
  Search,
  Phone,
  CalendarDays,
  FileText,
  UserMinus,
  MessageSquare,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

type TenantWithRoom = Tenant & { room_name: string };

const emptyCheckinForm = {
  name: "",
  phone: "",
  check_in_date: new Date().toISOString().split("T")[0],
  room_id: "",
};

const emptyEditForm = {
  name: "",
  phone: "",
  check_in_date: "",
  check_out_date: "",
  notes: "",
  room_id: "",
};

export default function TenantsPage() {
  const [tenants, setTenants] = useState<TenantWithRoom[]>([]);
  const [rooms, setRooms] = useState<RoomWithActiveTenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  // Dialog states
  const [checkinDialog, setCheckinDialog] = useState(false);
  const [editDialog, setEditDialog] = useState(false);
  const [checkoutDialog, setCheckoutDialog] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(false);

  // Form states
  const [checkinForm, setCheckinForm] = useState(emptyCheckinForm);
  const [editForm, setEditForm] = useState(emptyEditForm);
  const [targetTenant, setTargetTenant] = useState<TenantWithRoom | null>(null);
  
  const [checkoutNotes, setCheckoutNotes] = useState("");
  const [checkoutDate, setCheckoutDate] = useState(new Date().toISOString().split("T")[0]);
  const [submitting, setSubmitting] = useState(false);

  // Fetch all tenants
  const fetchTenants = useCallback(async () => {
    try {
      const res = await fetch("/api/tenants");
      if (!res.ok) throw new Error("Gagal mengambil data penghuni");
      const data = await res.json();
      setTenants(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal memuat data penghuni");
    }
  }, []);

  // Fetch rooms (to find vacant ones)
  const fetchRooms = useCallback(async () => {
    try {
      const res = await fetch("/api/rooms");
      if (!res.ok) throw new Error("Gagal mengambil data kamar");
      const data = await res.json();
      setRooms(data);
    } catch {
      toast.error("Gagal memuat data kamar");
    }
  }, []);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      await Promise.all([fetchTenants(), fetchRooms()]);
      setLoading(false);
    }
    loadData();
  }, [fetchTenants, fetchRooms]);

  // Handle Check-in submit
  async function handleCheckinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!checkinForm.room_id) {
      toast.error("Silakan pilih kamar");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/rooms/${checkinForm.room_id}/checkin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: checkinForm.name,
          phone: checkinForm.phone || null,
          check_in_date: checkinForm.check_in_date,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error);
      }

      toast.success("Penghuni baru berhasil terdaftar!");
      setCheckinDialog(false);
      setCheckinForm(emptyCheckinForm);
      await Promise.all([fetchTenants(), fetchRooms()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal mendaftarkan penghuni");
    } finally {
      setSubmitting(false);
    }
  }

  // Handle Edit submit
  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!targetTenant) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tenants/${targetTenant.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editForm.name,
          phone: editForm.phone || null,
          check_in_date: editForm.check_in_date,
          check_out_date: editForm.check_out_date || null,
          notes: editForm.notes || null,
          room_id: editForm.room_id,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error);
      }

      toast.success("Informasi penghuni berhasil diperbarui!");
      setEditDialog(false);
      await Promise.all([fetchTenants(), fetchRooms()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal memperbarui data");
    } finally {
      setSubmitting(false);
    }
  }

  // Handle Check-out submit
  async function handleCheckoutSubmit() {
    if (!targetTenant) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/rooms/${targetTenant.room_id}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes: checkoutNotes || null,
          check_out_date: checkoutDate,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error);
      }

      toast.success("Penghuni berhasil checkout. Kamar kembali kosong.");
      setCheckoutDialog(false);
      setCheckoutNotes("");
      setCheckoutDate(new Date().toISOString().split("T")[0]);
      await Promise.all([fetchTenants(), fetchRooms()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal memproses checkout");
    } finally {
      setSubmitting(false);
    }
  }

  // Handle Delete submit
  async function handleDeleteSubmit() {
    if (!targetTenant) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tenants/${targetTenant.id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error);
      }

      toast.success("Histori penghuni berhasil dihapus!");
      setDeleteDialog(false);
      await fetchTenants();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus rekaman");
    } finally {
      setSubmitting(false);
    }
  }

  // Helpers
  const formatDate = (d: string) => {
    if (!d) return "-";
    return new Date(d).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  const getVacantRooms = () => {
    // Rooms where there is no active tenant
    // Note that we cast type because rooms fetched from api/rooms includes active_tenant
    return rooms.filter((r) => !r.active_tenant);
  };

  const openEditDialog = (tenant: TenantWithRoom) => {
    setTargetTenant(tenant);
    setEditForm({
      name: tenant.name,
      phone: tenant.phone || "",
      check_in_date: tenant.check_in_date ? tenant.check_in_date.split("T")[0] : "",
      check_out_date: tenant.check_out_date ? tenant.check_out_date.split("T")[0] : "",
      notes: tenant.notes || "",
      room_id: tenant.room_id,
    });
    setEditDialog(true);
  };

  const openCheckoutDialog = (tenant: TenantWithRoom) => {
    setTargetTenant(tenant);
    setCheckoutDate(new Date().toISOString().split("T")[0]);
    setCheckoutNotes("");
    setCheckoutDialog(true);
  };

  const openDeleteDialog = (tenant: TenantWithRoom) => {
    setTargetTenant(tenant);
    setDeleteDialog(true);
  };

  // Filtered tenants list
  const filteredTenants = tenants.filter((t) => {
    const matchesSearch =
      t.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.room_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (t.phone && t.phone.includes(searchTerm));

    if (!matchesSearch) return false;

    if (statusFilter === "active") return !t.check_out_date;
    if (statusFilter === "inactive") return !!t.check_out_date;
    return true;
  });

  const totalCount = tenants.length;
  const activeCount = tenants.filter((t) => !t.check_out_date).length;
  const inactiveCount = totalCount - activeCount;
  const vacantRooms = getVacantRooms();

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Kelola Penghuni</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Kelola seluruh pendaftaran, keluar, dan histori penyewa kamar kost Anda.
          </p>
        </div>
        <Button
          onClick={() => {
            setCheckinForm(emptyCheckinForm);
            setCheckinDialog(true);
          }}
          className="gap-2 font-semibold"
          size="sm"
        >
          <Plus size={15} /> Pendaftaran Baru
        </Button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-border/60 shadow-xs">
          <CardContent className="flex items-center gap-4 py-5">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Users size={20} />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total Penghuni</p>
              <h3 className="text-2xl font-bold text-foreground mt-0.5">{totalCount}</h3>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-xs">
          <CardContent className="flex items-center gap-4 py-5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
              <UserCheck size={20} />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Penghuni Aktif</p>
              <h3 className="text-2xl font-bold text-foreground mt-0.5">{activeCount}</h3>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-xs">
          <CardContent className="flex items-center gap-4 py-5">
            <div className="w-10 h-10 rounded-xl bg-slate-500/10 text-slate-600 flex items-center justify-center">
              <UserX size={20} />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Riwayat / Keluar</p>
              <h3 className="text-2xl font-bold text-foreground mt-0.5">{inactiveCount}</h3>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search & filters */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Cari penghuni, kamar, atau nomor HP..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex items-center gap-2">
          {[
            { id: "all", label: "Semua" },
            { id: "active", label: "Aktif" },
            { id: "inactive", label: "Sudah Keluar" },
          ].map((f) => (
            <Button
              key={f.id}
              variant={statusFilter === f.id ? "default" : "outline"}
              onClick={() => setStatusFilter(f.id as "all" | "active" | "inactive")}
              size="sm"
              className="text-xs rounded-full font-medium"
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Main tenants display */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="animate-pulse border-border/60">
              <CardHeader className="flex flex-row items-center gap-3 pb-3">
                <div className="w-10 h-10 bg-muted rounded-full" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-4 bg-muted rounded w-3/4" />
                  <div className="h-3 bg-muted rounded w-1/2" />
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="h-3 bg-muted rounded" />
                <div className="h-3 bg-muted rounded w-2/3" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredTenants.length === 0 ? (
        <Card className="border-dashed border-2 border-border/60 shadow-none">
          <CardContent className="flex flex-col items-center justify-center py-16 gap-3">
            <div className="w-14 h-14 rounded-2xl bg-muted flex items-center justify-center">
              <Users className="text-muted-foreground" size={28} />
            </div>
            <div className="text-center">
              <p className="font-semibold text-foreground">Tidak ada penghuni ditemukan</p>
              <p className="text-sm text-muted-foreground mt-0.5">
                Coba ubah kata kunci pencarian atau daftarkan penghuni baru.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTenants.map((t) => {
            const isActive = !t.check_out_date;
            const initials = t.name
              ? t.name
                  .split(" ")
                  .slice(0, 2)
                  .map((n) => n[0])
                  .join("")
                  .toUpperCase()
              : "U";

            return (
              <Card
                key={t.id}
                className="border-border/60 shadow-xs hover:shadow-md transition-shadow duration-200 flex flex-col justify-between"
              >
                <div>
                  <CardHeader className="pb-3 flex flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"
                      }`}>
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-foreground truncate">{t.name}</h4>
                        <p className="text-xs text-muted-foreground">Kamar: <span className="font-semibold text-foreground">{t.room_name}</span></p>
                      </div>
                    </div>
                    <Badge
                      className={
                        isActive
                          ? "bg-emerald-100 text-emerald-700 border-emerald-200 hover:bg-emerald-100 shrink-0"
                          : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-100 shrink-0"
                      }
                    >
                      {isActive ? "Aktif" : "Keluar"}
                    </Badge>
                  </CardHeader>

                  <CardContent className="space-y-2.5 text-xs text-muted-foreground pb-4">
                    {t.phone && (
                      <div className="flex items-center gap-2">
                        <Phone size={12} className="shrink-0 text-muted-foreground/75" />
                        <span className="font-medium text-foreground">{t.phone}</span>
                        {isActive && (
                          <a
                            href={`https://wa.me/${t.phone.replace(/[^0-9]/g, "")}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center w-5 h-5 rounded-full hover:bg-muted text-emerald-600 hover:text-emerald-700 ml-1 transition-colors"
                          >
                            <MessageSquare size={10} />
                          </a>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <CalendarDays size={12} className="shrink-0 text-muted-foreground/75" />
                      <span>
                        {formatDate(t.check_in_date)} — {isActive ? <span className="text-emerald-600 font-semibold">Sekarang</span> : formatDate(t.check_out_date!)}
                      </span>
                    </div>

                    {t.notes && (
                      <div className="flex items-start gap-2 bg-muted/40 p-2 rounded-lg border border-border/30 mt-1">
                        <FileText size={12} className="shrink-0 text-muted-foreground/75 mt-0.5" />
                        <span className="italic leading-normal truncate-3-lines">{t.notes}</span>
                      </div>
                    )}
                  </CardContent>
                </div>

                <div className="px-4 pb-4 pt-0 border-t border-border/40 flex items-center gap-1.5 mt-auto">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="flex-1 text-xs text-muted-foreground hover:text-foreground h-8"
                    onClick={() => openEditDialog(t)}
                  >
                    <Pencil size={11} className="mr-1" /> Edit
                  </Button>
                  {isActive && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="flex-1 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 h-8"
                      onClick={() => openCheckoutDialog(t)}
                    >
                      <UserMinus size={11} className="mr-1" /> Checkout
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="px-2.5 text-muted-foreground hover:text-red-600 hover:bg-red-50 h-8"
                    onClick={() => openDeleteDialog(t)}
                  >
                    <Trash2 size={11} />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* ── Check-in Dialog (Tambah Penghuni) ── */}
      <Dialog open={checkinDialog} onOpenChange={setCheckinDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Pendaftaran Penghuni Baru</DialogTitle>
            <DialogDescription>
              Daftarkan penghuni baru dan masukkan ke kamar yang masih kosong.
            </DialogDescription>
          </DialogHeader>

          {vacantRooms.length === 0 ? (
            <div className="p-4 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-sm flex flex-col gap-2">
              <span className="font-semibold">Semua Kamar Penuh</span>
              <span>
                Tidak ada kamar kosong yang tersedia untuk ditempati saat ini. Silakan ubah status
                penghuni lain di kamar terkait, atau tambahkan kamar baru terlebih dahulu di menu
                &quot;Kelola Kamar&quot;.
              </span>
              <div className="flex gap-2 mt-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="bg-white hover:bg-amber-100 text-amber-900 border-amber-300"
                  onClick={() => setCheckinDialog(false)}
                >
                  Tutup
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleCheckinSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="ci_room">Pilih Kamar</Label>
                <Select
                  value={checkinForm.room_id}
                  onValueChange={(val) => setCheckinForm((f) => ({ ...f, room_id: val }))}
                >
                  <SelectTrigger id="ci_room" className="w-full">
                    <SelectValue placeholder="Pilih kamar kosong..." />
                  </SelectTrigger>
                  <SelectContent>
                    {vacantRooms.map((room) => (
                      <SelectItem key={room.id} value={room.id}>
                        {room.room_name} (Rp {room.base_price.toLocaleString("id-ID")}/bln)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="ci_name">Nama Lengkap</Label>
                <Input
                  id="ci_name"
                  placeholder="cth: Ahmad Dahlan"
                  value={checkinForm.name}
                  onChange={(e) => setCheckinForm((f) => ({ ...f, name: e.target.value }))}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ci_phone">
                  Nomor HP <span className="text-muted-foreground font-normal">(opsional)</span>
                </Label>
                <Input
                  id="ci_phone"
                  placeholder="cth: 08123456789"
                  value={checkinForm.phone}
                  onChange={(e) => setCheckinForm((f) => ({ ...f, phone: e.target.value }))}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ci_date">Tanggal Masuk</Label>
                <Input
                  id="ci_date"
                  type="date"
                  value={checkinForm.check_in_date}
                  onChange={(e) => setCheckinForm((f) => ({ ...f, check_in_date: e.target.value }))}
                  required
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCheckinDialog(false)}
                  disabled={submitting}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      Mendaftarkan...
                    </>
                  ) : (
                    "Daftarkan Penghuni"
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Edit Dialog ── */}
      <Dialog open={editDialog} onOpenChange={setEditDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Informasi Penghuni</DialogTitle>
            <DialogDescription>Perbarui detail rekaman penghuni kost.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit_name">Nama Lengkap</Label>
              <Input
                id="edit_name"
                value={editForm.name}
                onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit_phone">Nomor HP</Label>
              <Input
                id="edit_phone"
                value={editForm.phone}
                onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="edit_ci_date">Tanggal Masuk</Label>
                <Input
                  id="edit_ci_date"
                  type="date"
                  value={editForm.check_in_date}
                  onChange={(e) => setEditForm((f) => ({ ...f, check_in_date: e.target.value }))}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit_co_date">
                  Tanggal Keluar <span className="text-muted-foreground font-normal">(opsional)</span>
                </Label>
                <Input
                  id="edit_co_date"
                  type="date"
                  value={editForm.check_out_date}
                  onChange={(e) => setEditForm((f) => ({ ...f, check_out_date: e.target.value }))}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit_room">Kamar Kost</Label>
              <Select
                value={editForm.room_id}
                onValueChange={(val) => setEditForm((f) => ({ ...f, room_id: val }))}
              >
                <SelectTrigger id="edit_room" className="w-full">
                  <SelectValue placeholder="Pilih kamar..." />
                </SelectTrigger>
                <SelectContent>
                  {/* Selalu sertakan kamar saat ini dari penghuni yang sedang diedit */}
                  {targetTenant && (
                    <SelectItem value={targetTenant.room_id}>
                      {targetTenant.room_name} (Kamar Sekarang)
                    </SelectItem>
                  )}
                  {/* Ditambah kamar kosong lainnya */}
                  {vacantRooms
                    .filter((r) => r.id !== targetTenant?.room_id)
                    .map((room) => (
                      <SelectItem key={room.id} value={room.id}>
                        {room.room_name} (Kosong)
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit_notes">Catatan Tambahan</Label>
              <Input
                id="edit_notes"
                placeholder="cth: Mahasiswa ITB, bayar tiap tanggal 5"
                value={editForm.notes}
                onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditDialog(false)}
                disabled={submitting}
              >
                Batal
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Menyimpan...
                  </>
                ) : (
                  "Simpan Perubahan"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── Checkout Dialog ── */}
      <Dialog open={checkoutDialog} onOpenChange={setCheckoutDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Proses Checkout Penghuni</DialogTitle>
            <DialogDescription>
              Penghuni <span className="font-semibold text-foreground">{targetTenant?.name}</span> akan
              keluar dari kamar <span className="font-semibold text-foreground">{targetTenant?.room_name}</span>.
              Tagihan belum lunas untuk kamar ini akan ditandai <span className="font-semibold">Kedaluwarsa</span>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-2">
              <Label htmlFor="co_date">Tanggal Keluar</Label>
              <Input
                id="co_date"
                type="date"
                value={checkoutDate}
                onChange={(e) => setCheckoutDate(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="co_notes">
                Catatan Keluar <span className="text-muted-foreground font-normal">(opsional)</span>
              </Label>
              <Input
                id="co_notes"
                placeholder="cth: Kontrak habis, pindah kerja..."
                value={checkoutNotes}
                onChange={(e) => setCheckoutNotes(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCheckoutDialog(false)}
              disabled={submitting}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={handleCheckoutSubmit}
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Memproses...
                </>
              ) : (
                "Konfirmasi Checkout"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Dialog ── */}
      <Dialog open={deleteDialog} onOpenChange={setDeleteDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Hapus Histori Penghuni</DialogTitle>
            <DialogDescription>
              Yakin ingin menghapus rekaman penghuni{" "}
              <span className="font-semibold text-foreground">{targetTenant?.name}</span>?
              Tindakan ini permanen dan tidak dapat dibatalkan.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteDialog(false)}
              disabled={submitting}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteSubmit}
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Menghapus...
                </>
              ) : (
                "Ya, Hapus Rekaman"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
