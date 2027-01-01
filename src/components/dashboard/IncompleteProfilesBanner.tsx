 import { AlertCircle, Users, Mail, X } from "lucide-react";
 import { useState } from "react";
 import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
 import { Button } from "@/components/ui/button";
 import {
   Dialog,
   DialogContent,
   DialogDescription,
   DialogFooter,
   DialogHeader,
   DialogTitle,
 } from "@/components/ui/dialog";
 import {
   Table,
   TableBody,
   TableCell,
   TableHead,
   TableHeader,
   TableRow,
 } from "@/components/ui/table";
 import { Badge } from "@/components/ui/badge";
 import { Skeleton } from "@/components/ui/skeleton";
 import { 
   useIncompleteProfiles, 
   useIncompleteProfileCount,
   useSendProfileReminder 
 } from "@/hooks/useIncompleteProfiles";
 import { format, formatDistanceToNow } from "date-fns";
 import { id as localeId } from "date-fns/locale";
 
 export function IncompleteProfilesBanner() {
   const { data: count, isLoading: countLoading } = useIncompleteProfileCount();
   const { data: profiles, isLoading: profilesLoading } = useIncompleteProfiles();
   const sendReminder = useSendProfileReminder();
   const [isDialogOpen, setIsDialogOpen] = useState(false);
   const [selectedIds, setSelectedIds] = useState<string[]>([]);
   const [dismissed, setDismissed] = useState(false);
 
   if (countLoading || !count || count === 0 || dismissed) {
     return null;
   }
 
   const handleSendReminder = (userIds: string[]) => {
     sendReminder.mutate(userIds);
   };
 
   const handleSendBulk = () => {
     if (profiles) {
       handleSendReminder(profiles.map(p => p.id));
     }
   };
 
   const handleSendSelected = () => {
     if (selectedIds.length > 0) {
       handleSendReminder(selectedIds);
       setSelectedIds([]);
     }
   };
 
   const toggleSelection = (id: string) => {
     setSelectedIds(prev => 
       prev.includes(id) 
         ? prev.filter(i => i !== id)
         : [...prev, id]
     );
   };
 
   const toggleSelectAll = () => {
     if (profiles) {
       setSelectedIds(
         selectedIds.length === profiles.length 
           ? [] 
           : profiles.map(p => p.id)
       );
     }
   };
 
   return (
     <>
       <Alert className="border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-800 dark:bg-amber-950/20">
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="min-w-0 flex-1">
            <AlertTitle className="text-sm text-amber-900 dark:text-amber-100">
              {count} profil belum lengkap
            </AlertTitle>
            <AlertDescription className="sr-only">
              Daftar profil pengguna yang perlu menyelesaikan onboarding.
            </AlertDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsDialogOpen(true)}
            className="h-9 border-amber-300 px-2.5 text-amber-900 dark:border-amber-700 dark:text-amber-100"
          >
            <Users className="mr-1.5 h-4 w-4" />
            Lihat
          </Button>
          <Button
            size="sm"
            onClick={handleSendBulk}
            disabled={sendReminder.isPending}
            className="hidden h-9 bg-amber-600 px-2.5 text-white hover:bg-amber-700 sm:inline-flex"
          >
            <Mail className="mr-1.5 h-4 w-4" />
            Reminder
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setDismissed(true)}
            className="h-9 w-9 shrink-0 text-amber-600 dark:text-amber-400"
            aria-label="Tutup peringatan profil"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </Alert>
 
       <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
         <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
           <DialogHeader>
             <DialogTitle>User dengan Profil Belum Lengkap</DialogTitle>
             <DialogDescription>
               {count} user perlu menyelesaikan profil mereka untuk mengakses fitur lengkap.
             </DialogDescription>
           </DialogHeader>
 
           {profilesLoading ? (
             <div className="space-y-2">
               {Array.from({ length: 5 }).map((_, i) => (
                 <Skeleton key={i} className="h-16 w-full" />
               ))}
             </div>
           ) : profiles && profiles.length > 0 ? (
             <>
               <div className="overflow-x-auto rounded-md border">
                 <Table>
                   <TableHeader>
                     <TableRow>
                       <TableHead className="w-12">
                         <input
                           type="checkbox"
                           checked={selectedIds.length === profiles.length}
                           onChange={toggleSelectAll}
                           className="rounded border-gray-300"
                         />
                       </TableHead>
                       <TableHead>Nama</TableHead>
                       <TableHead>Role Diminta</TableHead>
                       <TableHead>Kabupaten/Kota</TableHead>
                      <TableHead>Peringatan WA</TableHead>
                      <TableHead>Batas auto-delete</TableHead>
                      <TableHead>Status cleanup</TableHead>
                       <TableHead>Terdaftar</TableHead>
                       <TableHead className="w-24">Aksi</TableHead>
                     </TableRow>
                   </TableHeader>
                   <TableBody>
                     {profiles.map((profile) => (
                       <TableRow key={profile.id}>
                         <TableCell>
                           <input
                             type="checkbox"
                             checked={selectedIds.includes(profile.id)}
                             onChange={() => toggleSelection(profile.id)}
                             className="rounded border-gray-300"
                           />
                         </TableCell>
                         <TableCell className="font-medium">
                           {profile.full_name}
                         </TableCell>
                         <TableCell>
                           {profile.requested_role ? (
                             <Badge variant="outline">
                               {profile.requested_role}
                             </Badge>
                           ) : (
                             <span className="text-muted-foreground">-</span>
                           )}
                         </TableCell>
                         <TableCell>
                           {profile.kabupaten_kota_name || "-"}
                         </TableCell>
                        <TableCell className="text-sm">
                          {profile.incomplete_warned_at
                            ? `Terkirim ${formatDistanceToNow(new Date(profile.incomplete_warned_at), { addSuffix: true, locale: localeId })}`
                            : "Belum dikirim"}
                        </TableCell>
                        <TableCell className="text-sm">
                          {profile.incomplete_cleanup_after
                            ? format(new Date(profile.incomplete_cleanup_after), "d MMM yyyy", { locale: localeId })
                            : "-"}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{profile.incomplete_cleanup_status || "Belum dijadwalkan"}</Badge>
                        </TableCell>
                         <TableCell className="text-sm text-muted-foreground">
                           {formatDistanceToNow(new Date(profile.created_at), {
                             addSuffix: true,
                             locale: localeId,
                           })}
                         </TableCell>
                         <TableCell>
                           <Button
                             size="sm"
                             variant="ghost"
                             onClick={() => handleSendReminder([profile.id])}
                             disabled={sendReminder.isPending}
                           >
                             <Mail className="h-4 w-4" />
                           </Button>
                         </TableCell>
                       </TableRow>
                     ))}
                   </TableBody>
                 </Table>
               </div>
 
               <DialogFooter>
                 <div className="flex items-center justify-between w-full">
                   <div className="text-sm text-muted-foreground">
                     {selectedIds.length > 0 && (
                       <span>{selectedIds.length} user dipilih</span>
                     )}
                   </div>
                   <div className="flex gap-2">
                     <Button
                       variant="outline"
                       onClick={() => setIsDialogOpen(false)}
                     >
                       Tutup
                     </Button>
                     {selectedIds.length > 0 && (
                       <Button
                         onClick={handleSendSelected}
                         disabled={sendReminder.isPending}
                       >
                         <Mail className="h-4 w-4 mr-2" />
                         Kirim ke {selectedIds.length} User
                       </Button>
                     )}
                   </div>
                 </div>
               </DialogFooter>
             </>
           ) : (
             <div className="text-center py-8 text-muted-foreground">
               Tidak ada user dengan profil belum lengkap
             </div>
           )}
         </DialogContent>
       </Dialog>
     </>
   );
 }