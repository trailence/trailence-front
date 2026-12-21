import { Component, Input } from '@angular/core';
import { AvatarComponent } from '../avatar/avatar.component';
import { ContributionsBadgesComponent } from '../contributions-badges/contribution-badges.component';
import { I18nService } from '@trailence/services/i18n/i18n.service';
import { UserProfile } from '@trailence/services/contribution/user-profile';

@Component({
  selector: 'app-user-public-profile',
  templateUrl: './user-public-profile.component.html',
  styleUrl: './user-public-profile.component.scss',
  imports: [
    AvatarComponent,
    ContributionsBadgesComponent,
  ]
})
export class UserPublicProfileComponent {

  @Input() userProfile?: UserProfile;

  constructor(
    public readonly i18n: I18nService,
  ) {}

}
