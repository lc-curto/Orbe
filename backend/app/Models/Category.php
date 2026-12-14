<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Model;

final class Category extends Model
{
    protected $fillable = ['user_id', 'name', 'nature', 'status', 'classification', 'is_system', 'system_key'];

    protected function casts(): array
    {
        return ['is_system' => 'boolean'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function operations(): HasMany
    {
        return $this->hasMany(Operation::class);
    }

    public function recurrenceSchedules(): HasMany
    {
        return $this->hasMany(RecurrenceSchedule::class);
    }

    public function recurrenceOccurrences(): HasMany
    {
        return $this->hasMany(RecurrenceOccurrence::class);
    }

    public function installmentPlans(): HasMany
    {
        return $this->hasMany(InstallmentPlan::class);
    }
}
