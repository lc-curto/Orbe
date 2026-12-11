<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class CardOpeningBalanceReconstructionInstallment extends Model
{
    protected $fillable = [
        'reconstruction_id',
        'invoice_id',
        'installment_number',
        'amount',
    ];

    protected $casts = [
        'installment_number' => 'integer',
        'amount' => 'decimal:4',
    ];

    public function reconstruction()
    {
        return $this->belongsTo(CardOpeningBalanceReconstruction::class, 'reconstruction_id');
    }

    public function invoice()
    {
        return $this->belongsTo(CardInvoice::class);
    }
}
