/**
 * ImageDeleteConfirm
 * ------------------
 * One confirmation before an image is deleted. Presentation only.
 */

import React from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { REPORT_FONT_BODY } from '@/components/report/typography/reportTypography';

export default function ImageDeleteConfirm({ asset, onCancel, onConfirm }) {
  return (
    <AlertDialog open={Boolean(asset)} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <AlertDialogContent style={{ fontFamily: REPORT_FONT_BODY }}>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this image?</AlertDialogTitle>
          <AlertDialogDescription>
            It will be removed from the project library and from any proposal that uses it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => onConfirm(asset)} className="bg-[#213428] hover:bg-[#2A4434]">
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}