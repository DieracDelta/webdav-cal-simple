{
  description = "CalDAV Calendar Web Frontend";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f system);
    in
    {
      packages = forAllSystems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in
        {
          default = pkgs.stdenv.mkDerivation {
            pname = "caldav-calendar-web";
            version = "0.1.0";

            src = ./.;

            installPhase = ''
              mkdir -p $out
              cp -r index.html css js $out/
            '';

            meta = with pkgs.lib; {
              description = "CalDAV Calendar Web Frontend with Gruvbox theme";
              homepage = "https://github.com/jrestivo/webdav_calendar_view";
              license = licenses.mit;
              platforms = platforms.all;
            };
          };
        });

      # Overlay for easy integration into NixOS configs
      overlays.default = final: prev: {
        caldav-calendar-web = self.packages.${final.system}.default;
      };
    };
}
